using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The Postgres blob store as two pods use it: the same blob database, each pod with a data folder of its own. Always on
// Postgres and Redis (TwoInstances), whatever tier the run is on.
[TestFixture]
[CancelAfter(120000)]
public class BlobAcrossInstancesTests
{
    // How long ApplyAsync gets to finish while the lock is held. It is not the proof (pg_locks shows it queued); it is the check.

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));

    [Test]
    public async Task Get_WhenPutOnInstanceA_ShouldReturnBytesOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var onA = pods.A.Services.GetRequiredService<IBlobStore>();
        var onB = pods.B.Services.GetRequiredService<IBlobStore>();
        var bytes = new byte[] { 7, 8, 9, 10 };

        await onA.PutAsync("images/deck_x/img_x", new MemoryStream(bytes), "image/png", CancellationToken.None);

        onA.ShouldBeOfType<PostgresBlobStore>();
        await using var read = (await onB.GetAsync("images/deck_x/img_x", CancellationToken.None)).ShouldNotBeNull().Content;
        using var copy = new MemoryStream();
        await read.CopyToAsync(copy);
        copy.ToArray().ShouldBe(bytes);
    }

    // The blob database is not the app's: the table is created there at startup and not in the app's database.
    [Test]
    public async Task PostgresBlobStore_WhenBlobDbIsAnotherDatabase_ShouldCreateItsTableThere()
    {
        var appDatabase = TestDb.Clone();
        var blobDatabase = TestDb.CreateEmpty();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(appDatabase, redis: false, new Dictionary<string, string?> { [BlobStoreServices.DB_CONNECTION] = blobDatabase });
            await using var factory = TestAppFactory.Create(dbPath, _clock, storage: storage);

            await factory.Services.GetRequiredService<IBlobStore>().PutAsync("avatars/u/p", new MemoryStream([1]), "image/png", CancellationToken.None);

            (await TableCountAsync(blobDatabase)).ShouldBe(1);
            (await TableCountAsync(appDatabase)).ShouldBe(0);
        }
        finally
        {
            TestDb.Drop(appDatabase);
            TestDb.Drop(blobDatabase);
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // Both pods start in the same moment on a database with nothing in it, so both run CREATE TABLE IF NOT EXISTS together.
    [Test]
    public async Task PostgresBlobStore_WhenTwoInstancesCreateTheTableAtOnce_ShouldBothStart()
    {
        await using var pods = await TwoInstances.StartAsync(_clock, emptyDatabase: true);

        foreach (var instance in new[] { pods.A, pods.B })
        {
            var store = instance.Services.GetRequiredService<IBlobStore>();
            await store.PutAsync("templates/t/a", new MemoryStream([1]), "image/png", CancellationToken.None);
            (await store.ExistsAsync("templates/t/a", CancellationToken.None)).ShouldBeTrue();
        }
    }

    [Test]
    public async Task PostgresBlobSchema_WhenManyApplyAtOnce_ShouldAllSucceed()
    {
        var database = TestDb.CreateEmpty();
        try
        {
            await using var dataSource = NpgsqlDataSource.Create(database);

            await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(() => PostgresBlobSchema.ApplyAsync(dataSource, CancellationToken.None))));

            (await TableCountAsync(database)).ShouldBe(1);
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    // The advisory lock is what makes two creators take turns: with the lock held elsewhere, ApplyAsync cannot proceed.
    // A data source whose connections carry lock_timeout turns "waits" into SQLSTATE 55P03, so the test never sleeps.
    [Test]
    public async Task PostgresBlobSchema_WhenTheAdvisoryLockIsHeld_ShouldBlockUntilItIsReleased()
    {
        var database = TestDb.CreateEmpty();
        try
        {
            await using var impatient = NpgsqlDataSource.Create(new NpgsqlConnectionStringBuilder(database) { Options = "-c lock_timeout=200" }.ConnectionString);
            await using var holder = new NpgsqlConnection(database);
            await holder.OpenAsync();
            await RunLockStatementAsync(holder, "SELECT pg_advisory_lock(hashtext(@name))");

            var blocked = await Should.ThrowAsync<PostgresException>(() => PostgresBlobSchema.ApplyAsync(impatient, CancellationToken.None));

            blocked.SqlState.ShouldBe(PostgresErrorCodes.LockNotAvailable);
            (await TableCountAsync(database)).ShouldBe(0);

            await RunLockStatementAsync(holder, "SELECT pg_advisory_unlock(hashtext(@name))");
            await PostgresBlobSchema.ApplyAsync(impatient, CancellationToken.None);
            (await TableCountAsync(database)).ShouldBe(1);
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    private static async Task RunLockStatementAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("name", PostgresBlobSchema.LOCK_NAME);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task<long> TableCountAsync(string database)
    {
        await using var connection = new NpgsqlConnection(database);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_name = @name", connection);
        command.Parameters.AddWithValue("name", PostgresBlobSchema.TABLE);
        return (long)(await command.ExecuteScalarAsync())!;
    }
}
