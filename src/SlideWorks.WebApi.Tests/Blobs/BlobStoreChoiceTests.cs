using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Blobs;

[TestFixture]
public class BlobStoreChoiceTests
{
    private const string S3_WITH_SECRET = "bucket=slides;serviceUrl=http://rustfs:9000;accessKey=AKIAEXAMPLE;secretKey=hunter2-very-secret;forcePathStyle=true";
    private const string DB = "Host=db;Database=blobs;Username=app;Password=hunter2-db-secret";

    private static IConfiguration Config(params (string Key, string Value)[] settings)
        => new ConfigurationBuilder().AddInMemoryCollection(settings.ToDictionary(s => s.Key, s => (string?)s.Value)).Build();

    [Test]
    public void From_WhenBothSet_ShouldPickS3AndWarn()
    {
        var choice = BlobStoreChoice.From(Config((BlobStoreServices.S3_CONNECTION, S3_WITH_SECRET), (BlobStoreServices.DB_CONNECTION, DB)), "/app");

        choice.Kind.ShouldBe(BlobStoreKind.S3);
        choice.Warning.ShouldNotBeNull().ShouldContain("S3 wins");
    }

    [Test]
    public void From_WhenOnlyDbSet_ShouldPickPostgres()
    {
        var choice = BlobStoreChoice.From(Config((BlobStoreServices.DB_CONNECTION, DB)), "/app");

        choice.Kind.ShouldBe(BlobStoreKind.Postgres);
        choice.Warning.ShouldBeNull();
        choice.Description.ShouldNotContain("hunter2-db-secret");
        choice.Description.ShouldContain("Database=blobs");
    }

    [Test]
    public void From_WhenDbHasASslPassword_ShouldNotPrintIt()
    {
        var withSsl = "Host=db;Database=blobs;Username=app;Password=hunter2-db-secret;SSL Password=key-pass-secret;SSL Mode=Require";

        var choice = BlobStoreChoice.From(Config((BlobStoreServices.DB_CONNECTION, withSsl)), "/app");

        choice.Description.ShouldNotContain("key-pass-secret");
        choice.Description.ShouldNotContain("hunter2-db-secret");
        choice.Description.ShouldContain("Database=blobs");
    }

    [Test]
    public void From_WhenNoneSet_ShouldPickTheDataFolder()
    {
        var withPath = BlobStoreChoice.From(Config((ImageStore.DATA_PATH_SETTING, "/var/slides")), "/app");
        var relative = BlobStoreChoice.From(Config((ImageStore.DATA_PATH_SETTING, "data")), "/app");
        var unset = BlobStoreChoice.From(Config(), "/app");

        withPath.ShouldBe(new BlobStoreChoice(BlobStoreKind.File, "/var/slides", null));
        relative.Description.ShouldBe("/app/data");
        unset.Description.ShouldBe("/data");
    }

    [Test]
    public void Describe_WhenS3HasASecret_ShouldNotPrintIt()
    {
        var choice = BlobStoreChoice.From(Config((BlobStoreServices.S3_CONNECTION, S3_WITH_SECRET)), "/app");

        choice.Description.ShouldNotContain("hunter2-very-secret");
        choice.Description.ShouldContain("bucket=slides");
        choice.Description.ShouldContain("secretKey=***");
        S3BlobConnection.Parse(S3_WITH_SECRET).ToString().ShouldNotContain("hunter2-very-secret");
        choice.ToString().ShouldNotContain("hunter2-very-secret");
    }

    [Test]
    public async Task Resolve_WhenS3IsSet_ShouldBuildTheS3Shell()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using var factory = TestAppFactory.Create(dbPath, new FakeTimeProvider(), new Dictionary<string, string?> { [BlobStoreServices.S3_CONNECTION] = "bucket=slides;region=eu-west-1" });

            var store = factory.Services.GetRequiredService<IBlobStore>();

            store.ShouldBeOfType<S3BlobStore>().Connection.Bucket.ShouldBe("slides");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task BlobStoreStartup_WhenRedisSetAndNoSharedStore_ShouldRefuseToStart()
    {
        var database = TestDb.CreateEmpty();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database, redis: false, new Dictionary<string, string?> { [StorageSettings.REDIS_CONNECTION] = RedisServer.ScenarioConnectionString() });
            await using var factory = TestAppFactory.Create(dbPath, new FakeTimeProvider(), storage: storage);

            var refusal = Should.Throw<Exception>(() => _ = factory.Server);

            Messages(refusal).ShouldContain(StartupChecks.REDIS_NEEDS_SHARED_BLOBS);
            StartupChecks.REDIS_NEEDS_SHARED_BLOBS.ShouldBe("SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_BLOB_S3_CONNECTION or SLIDEWORKS_BLOB_DB_CONNECTION: instances cannot share a local folder.");
            (await TableCountAsync(database, PostgresBlobSchema.TABLE)).ShouldBe(0, "a refused start must not create the blob table");
            (await TableCountAsync(database, "__EFMigrationsHistory")).ShouldBe(0, "a refused start must not migrate");
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // C1: SLIDEWORKS_DB_MIGRATE=false only skips EF's MigrateAsync; the blob table is still created.
    [Test]
    public async Task BlobStoreStartup_WhenMigrateIsFalse_ShouldStillCreateTheBlobTable()
    {
        var database = TestDb.Clone();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database, redis: false, new Dictionary<string, string?>
            {
                [StorageSettings.DB_MIGRATE] = "false",
                [BlobStoreServices.DB_CONNECTION] = database,
            });
            await using var factory = TestAppFactory.Create(dbPath, new FakeTimeProvider(), storage: storage);

            _ = factory.Server;

            (await TableCountAsync(database, PostgresBlobSchema.TABLE)).ShouldBe(1);
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static async Task<long> TableCountAsync(string database, string table)
    {
        await using var connection = new NpgsqlConnection(database);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_name = @name", connection);
        command.Parameters.AddWithValue("name", table);
        return (long)(await command.ExecuteScalarAsync())!;
    }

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
