using System.Net;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;
using StackExchange.Redis;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The platform seam of the scale-out (SW-1169 wave 0): provider selection, the Postgres migration set, the Redis checks and
// the SignalR backplane. Every host here runs on Postgres and Redis whatever tier the run is on (TestDb, TwoInstances);
// the fixture's own host is the default tier's, and carries the stand-in that makes live calls unavailable.
[TestFixture]
[CancelAfter(120000)]
public class PlatformTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddSingleton<IDeckAccess, UnavailableDeckAccess>();

    [Test]
    public async Task Startup_WhenDbConnectionIsSet_ShouldStoreDataInPostgres()
    {
        var database = TestDb.Clone();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using var factory = TestAppFactory.Create(dbPath, Clock, storage: TestDb.SharedSettings(database, redis: false));
            using var client = factory.CreateClient();
            client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
            client.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, TestUser.Sam.Email);

            var deck = await SharingApi.CreateDeckAsync(client);

            await using var connection = new NpgsqlConnection(database);
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand("SELECT count(*) FROM \"Decks\" WHERE \"Id\" = @id", connection);
            command.Parameters.AddWithValue("id", deck);
            ((long)(await command.ExecuteScalarAsync())!).ShouldBe(1);
            File.Exists(dbPath).ShouldBeFalse("a Postgres host must not create the SQLite file");
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // Redis is unreachable here, so a host that checked Redis before Postgres would log the other line.
    [Test]
    public async Task Startup_WhenRedisIsSetWithoutDbConnection_ShouldRefuseToStart()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        CapturingLoggerProvider? logs = null;
        try
        {
            await using var factory = TestAppFactory.Create(
                dbPath,
                Clock,
                configureServices: services => logs = CapturingLoggerProvider.Replace<StartupChecks.IRefusals>(services),
                storage: new Dictionary<string, string?> { [StorageSettings.REDIS_CONNECTION] = "127.0.0.1:1,connectTimeout=500" });

            Should.Throw<Exception>(() => _ = factory.Server);

            logs!.Lines.ShouldBe([$"{typeof(StartupChecks.IRefusals).FullName}: SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_DB_CONNECTION: instances cannot share a SQLite file."]);
            File.Exists(dbPath).ShouldBeFalse("a refused start must write nothing");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Startup_WhenRedisDoesNotAnswer_ShouldRefuseToStart()
    {
        var database = TestDb.CreateEmpty();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database, redis: false, new Dictionary<string, string?>
            {
                [StorageSettings.REDIS_CONNECTION] = "127.0.0.1:1,connectTimeout=500,channelPrefix=slideworks-test-down",
            });
            await using var factory = TestAppFactory.Create(dbPath, Clock, storage: storage);

            var refusal = Should.Throw<Exception>(() => _ = factory.Server);

            Messages(refusal).ShouldContain(StartupChecks.REDIS_DID_NOT_ANSWER);
            await using var connection = new NpgsqlConnection(database);
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_name = '__EFMigrationsHistory'", connection);
            ((long)(await command.ExecuteScalarAsync())!).ShouldBe(0, "a refused start must not migrate");
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // Both hosts start on a database with nothing in it, and each is held just before it asks for the migration advisory lock
    // (DatabaseMigrator) until the other is there too (MigrationLockRendezvous): so both really are migrating together. The
    // lock makes one apply every migration and the other find them applied, so each is recorded in the history exactly once.
    [Test]
    public async Task Startup_WhenTwoInstancesStartOnAnEmptyDatabase_ShouldBothServe()
    {
        var rendezvous = new MigrationLockRendezvous(parties: 2);

        await using var pods = await TwoInstances.StartAsync(Clock, emptyDatabase: true, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(rendezvous)));

        rendezvous.Arrivals.ShouldBe(2, "each host takes the migration lock once");
        using (var scope = pods.A.Services.CreateScope())
        {
            var migrations = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetMigrations().Count();
            rendezvous.Recorded.ShouldBe(migrations, "the hosts took turns, so no migration was applied twice");
        }
        foreach (var instance in new[] { pods.A, pods.B })
        {
            using var client = instance.ClientFor(TestUser.Sam);
            (await client.GetAsync("/health")).StatusCode.ShouldBe(HttpStatusCode.OK);
            using var scope = instance.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
            (await db.Database.GetAppliedMigrationsAsync()).Count().ShouldBe(db.Database.GetMigrations().Count());
        }
    }

    // The migration lock is released when migrating is done, not left to the pool: with No Reset On Close a closed connection keeps
    // its session, so a lock only closed over would stay held for as long as the pod runs and block the next pod.
    [Test]
    public async Task Startup_WhenTheConnectionIsPooledWithoutReset_ShouldNotLeaveTheMigrationLockHeld()
    {
        var database = TestDb.CreateEmpty();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database + ";No Reset On Close=true", redis: false);
            await using var factory = TestAppFactory.Create(dbPath, Clock, storage: storage);

            _ = factory.Server;

            await using var connection = new NpgsqlConnection(new NpgsqlConnectionStringBuilder(database) { Pooling = false }.ConnectionString);
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND database = (SELECT oid FROM pg_database WHERE datname = current_database())", connection);
            ((long)(await command.ExecuteScalarAsync())!).ShouldBe(0, "the migration lock must not outlive the migration");
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Startup_WhenMigrateIsFalse_ShouldNotMigrate()
    {
        var database = TestDb.CreateEmpty();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database, redis: false, new Dictionary<string, string?> { [StorageSettings.DB_MIGRATE] = "false" });
            await using var factory = TestAppFactory.Create(dbPath, Clock, storage: storage);

            _ = factory.Server;

            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Database.GetAppliedMigrationsAsync()).ShouldBeEmpty();
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // The startup load of the hosted models is mandatory (SW-1261 C3): a read that fails stops startup, unless migrations are off
    // and the schema is behind (nothing to read yet). Here the schema is complete: cloned with its migrations applied, or migrated
    // by this host.
    [TestCase(true, false)]
    [TestCase(false, true)]
    public async Task Startup_WhenTheHostedModelsLoadFailsAndTheSchemaIsCurrent_ShouldStopStartup(bool migrates, bool cloned)
    {
        var database = cloned ? TestDb.Clone() : TestDb.CreateEmpty();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database, redis: false, new Dictionary<string, string?> { [StorageSettings.DB_MIGRATE] = migrates ? "true" : "false" });
            await using var factory = TestAppFactory.Create(dbPath, Clock, storage: storage, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(new FailingHostedModelsRead())));

            var refusal = Should.Throw<Exception>(() => _ = factory.Server);

            Messages(refusal).ShouldContain(FailingHostedModelsRead.MESSAGE);
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private sealed class FailingHostedModelsRead : Microsoft.EntityFrameworkCore.Diagnostics.DbCommandInterceptor
    {
        public const string MESSAGE = "hosted models read refused by the test";

        public override ValueTask<Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<System.Data.Common.DbDataReader>> ReaderExecutingAsync(System.Data.Common.DbCommand command, Microsoft.EntityFrameworkCore.Diagnostics.CommandEventData eventData, Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<System.Data.Common.DbDataReader> result, CancellationToken cancellationToken = default)
            => command.CommandText.Contains("\"TranslationHostedModels\"", StringComparison.Ordinal) ? throw new InvalidOperationException(MESSAGE) : ValueTask.FromResult(result);
    }

    [Test]
    public async Task Deck_WhenCreatedOnInstanceA_ShouldBeReadOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(Clock);
        using var onA = pods.A.ClientFor(TestUser.Sam);
        using var onB = pods.B.ClientFor(TestUser.Sam);

        var deck = await SharingApi.CreateDeckAsync(onA, "Made on A");

        var read = await onB.GetAsync($"/api/decks/{deck}");
        read.StatusCode.ShouldBe(HttpStatusCode.OK, await read.Content.ReadAsStringAsync());
        (await read.Content.ReadAsStringAsync()).ShouldContain("Made on A");
    }

    // A value written at +07:00 is the same instant when read back, compares against a UTC value by instant, and orders
    // among UTC values by instant (D8).
    [Test]
    public async Task DateTimeOffset_WhenWrittenWithAnOffset_ShouldRoundTripAsTheSameInstant()
    {
        var database = TestDb.Clone();
        try
        {
            var options = new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql(database).Options;
            var start = Clock.GetUtcNow();
            var early = start.ToOffset(TimeSpan.FromHours(7));
            var middle = start.AddHours(1).ToOffset(TimeSpan.FromHours(7));
            var late = start.AddHours(2);
            await using (var write = new PostgresAppDbContext(options))
            {
                write.EmailSuppressions.AddRange(
                    new EmailSuppression { Email = "late@team.example", At = late },
                    new EmailSuppression { Email = "early@team.example", At = early },
                    new EmailSuppression { Email = "middle@team.example", At = middle });
                await write.SaveChangesAsync();
            }

            await using var read = new PostgresAppDbContext(options);
            var ordered = await read.EmailSuppressions.AsNoTracking().OrderBy(s => s.At).ToListAsync();
            var afterEarly = await read.EmailSuppressions.AsNoTracking().Where(s => s.At > early).Select(s => s.Email).ToListAsync();

            ordered.Select(s => s.Email).ShouldBe(["early@team.example", "middle@team.example", "late@team.example"]);
            ordered[0].At.UtcTicks.ShouldBe(early.UtcTicks);
            ordered[0].At.Offset.ShouldBe(TimeSpan.Zero);
            ordered[1].At.UtcTicks.ShouldBe(middle.UtcTicks);
            afterEarly.Count.ShouldBe(2);
            afterEarly.ShouldNotContain("early@team.example");
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    [Test]
    public async Task Model_WhenBuiltForEitherProvider_ShouldHaveNoPendingChanges()
    {
        await using var sqlite = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite("Data Source=:memory:").Options);
        await using var postgres = new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql("Host=unused").Options);

        sqlite.Database.HasPendingModelChanges().ShouldBeFalse("add a SQLite migration (Migrations/) for the model change");
        postgres.Database.HasPendingModelChanges().ShouldBeFalse("add a Postgres migration (Migrations/Postgres/) for the model change");
    }

    // HasPendingModelChanges reads only the snapshot. A merge can leave the newest migration's .Designer.cs file without the
    // model changes of a migration that now sorts before it.
    [Test]
    public async Task Model_WhenComparedWithTheLastDesignerFile_ShouldMatch()
    {
        await using var sqlite = new SqliteAppDbContext(new DbContextOptionsBuilder<SqliteAppDbContext>().UseSqlite("Data Source=:memory:").Options);
        await using var postgres = new PostgresAppDbContext(new DbContextOptionsBuilder<PostgresAppDbContext>().UseNpgsql("Host=unused").Options);
        const string FIX = "is out of date: if main brought in another migration, remove yours, merge main, then add it again for both contexts";

        LastDesignerFileIsStale(sqlite).ShouldBeFalse($"The last .Designer.cs file in Migrations/ {FIX}");
        LastDesignerFileIsStale(postgres).ShouldBeFalse($"The last .Designer.cs file in Migrations/Postgres/ {FIX}");
    }

    private static bool LastDesignerFileIsStale(DbContext db)
    {
        var migrations = db.GetService<IMigrationsAssembly>();
        var last = migrations.CreateMigration(migrations.Migrations.Last().Value, db.Database.ProviderName!);
        var target = last.TargetModel is IMutableModel mutable ? mutable.FinalizeModel() : last.TargetModel;
        var described = db.GetService<IModelRuntimeInitializer>().Initialize(target);
        var current = db.GetService<IDesignTimeModel>().Model;
        return db.GetService<IMigrationsModelDiffer>().HasDifferences(described.GetRelationalModel(), current.GetRelationalModel());
    }

    // A deck event published on A is sent by A's relay to the deck's group; the backplane carries it to the connection on B.
    [Test]
    public async Task HubSend_WhenSentOnInstanceA_ShouldReachAClientOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(Clock);
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(owner, "Backplane deck");
        await using var receiver = await HubReceiver.StartAsync(pods.B.Factory, TestUser.Sam);
        await receiver.Connection.InvokeAsync("JoinDeck", deck);

        await pods.A.Services.GetRequiredService<IDeckEvents>().PublishAsync(new DeckChanged(deck));

        (await receiver.NextAsync()).GetProperty("deckId").GetString().ShouldBe(deck);
    }

    // SignalR's backplane channels sit under "<channelPrefix>:signalr:", and nothing else on the shared connection is
    // prefixed with it: a live channel (C5) is exactly the name its owner gives, "<channelPrefix>:live:...".
    [Test]
    public async Task Backplane_WhenAHubSendIsMade_ShouldUseChannelsUnderTheSignalrPrefixAndLeaveTheSharedConnectionUnprefixed()
    {
        await using var pods = await TwoInstances.StartAsync(Clock);
        var prefix = pods.A.Services.GetRequiredService<RedisConnection>().ChannelPrefix;

        var seen = await ChannelsSeenAfterAHubSendAsync(pods, prefix);

        var backplane = seen.Where(c => c.Contains("DeckHub", StringComparison.Ordinal)).ToList();
        backplane.ShouldNotBeEmpty();
        backplane.ShouldAllBe(c => c.StartsWith($"{prefix}:signalr:", StringComparison.Ordinal));
        seen.Where(c => c.StartsWith(prefix, StringComparison.Ordinal) && !c.StartsWith($"{prefix}:signalr:", StringComparison.Ordinal))
            .ShouldBe([$"{prefix}:live:probe"], "the shared connection must publish a channel under exactly the name it is given");
    }

    // C1: without channelPrefix in the connection string the namespace is "slideworks".
    [Test]
    public async Task Backplane_WhenTheConnectionStringHasNoChannelPrefix_ShouldUseTheDefaultNamespace()
    {
        await using var pods = await TwoInstances.StartAsync(Clock, extraConfig: new Dictionary<string, string?>
        {
            [StorageSettings.REDIS_CONNECTION] = RedisServer.ConnectionString,
        });
        pods.A.Services.GetRequiredService<RedisConnection>().ChannelPrefix.ShouldBe("slideworks");

        var seen = await ChannelsSeenAfterAHubSendAsync(pods, "slideworks");

        seen.Where(c => c.Contains("DeckHub", StringComparison.Ordinal)).ShouldContain(c => c.StartsWith("slideworks:signalr:", StringComparison.Ordinal));
    }

    // Subscribes a plain connection to every channel, sends one deck event on A (received on B), publishes one probe on A's
    // shared connection, and returns the channel names that started with the prefix.
    private static async Task<List<string>> ChannelsSeenAfterAHubSendAsync(TwoInstances pods, string prefix)
    {
        await using var listener = await ConnectionMultiplexer.ConnectAsync(RedisServer.ConnectionString);
        var channels = new System.Collections.Concurrent.ConcurrentBag<string>();
        var probeSeen = new TaskCompletionSource();
        await listener.GetSubscriber().SubscribeAsync(RedisChannel.Pattern("*"), (channel, _) =>
        {
            var name = channel.ToString();
            if (name.StartsWith(prefix, StringComparison.Ordinal))
            {
                channels.Add(name);
            }
            if (name == $"{prefix}:live:probe")
            {
                probeSeen.TrySetResult();
            }
        });
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(owner, "Prefix deck");
        await using var receiver = await HubReceiver.StartAsync(pods.B.Factory, TestUser.Sam);
        await receiver.Connection.InvokeAsync("JoinDeck", deck);

        await pods.A.Services.GetRequiredService<IDeckEvents>().PublishAsync(new DeckChanged(deck));
        await receiver.NextAsync();
        var shared = await pods.A.Services.GetRequiredService<RedisConnection>().ConnectAsync();
        await shared.GetSubscriber().PublishAsync(RedisChannel.Literal($"{prefix}:live:probe"), "x");
        if (await Task.WhenAny(probeSeen.Task, Task.Delay(Gate.DefaultLimit)) != probeSeen.Task)
        {
            throw new TimeoutException("The probe publish never reached the listener.");
        }
        return [.. channels];
    }

    [Test]
    public async Task LiveUnavailable_WhenThrownByAHubMethod_ShouldReachTheCallerAsLiveUnavailable()
    {
        await using var receiver = await HubReceiver.StartAsync(Factory, TestUser.Sam);

        var failure = await Should.ThrowAsync<HubException>(() => receiver.Connection.InvokeAsync("JoinDeck", "any-deck"));

        failure.Message.ShouldEndWith(LiveUnavailableException.CODE);
    }

    [Test]
    public async Task LiveUnavailable_WhenThrownByAnHttpRoute_ShouldAnswer503()
    {
        var response = await Client.GetAsync("/api/decks/any-deck");

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await response.Content.ReadAsStringAsync()).ShouldBe("{\"error\":\"live_unavailable\"}");
    }

    // The refusal travels up as the host fails to build, perhaps wrapped: every message in the chain.
    private static string Messages(Exception exception)
    {
        var messages = new List<string>();
        for (var e = exception; e != null; e = e.InnerException)
        {
            messages.Add(e.Message);
        }
        return string.Join(" | ", messages);
    }
}
