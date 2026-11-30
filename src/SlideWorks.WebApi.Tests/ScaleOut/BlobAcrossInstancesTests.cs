using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The Postgres blob store as two pods use it: the same blob database, each pod with a data folder of its own. Always on
// Postgres and Redis (TwoInstances), whatever tier the run is on.
[TestFixture]
[CancelAfter(120000)]
public class BlobAcrossInstancesTests
{
    // How long ApplyAsync gets to finish while the lock is held. It is not the proof (pg_locks shows it queued); it is the check.
    private static readonly TimeSpan WaitsFor = TimeSpan.FromMilliseconds(300);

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

    // The advisory lock is what makes two creators take turns: with the lock held elsewhere, ApplyAsync waits.
    [Test]
    public async Task PostgresBlobSchema_WhenTheAdvisoryLockIsHeld_ShouldWaitUntilItIsReleased()
    {
        var database = TestDb.CreateEmpty();
        try
        {
            await using var dataSource = NpgsqlDataSource.Create(database);
            await using var holder = new NpgsqlConnection(database);
            await holder.OpenAsync();
            await using (var acquire = new NpgsqlCommand("SELECT pg_advisory_lock(hashtext(@name))", holder))
            {
                acquire.Parameters.AddWithValue("name", PostgresBlobSchema.LOCK_NAME);
                await acquire.ExecuteNonQueryAsync();
            }

            var apply = Task.Run(() => PostgresBlobSchema.ApplyAsync(dataSource, CancellationToken.None));
            await WaitUntilSomeoneWaitsOnAnAdvisoryLockAsync(database);
            var finishedEarly = await Task.WhenAny(apply, Task.Delay(WaitsFor)) == apply;

            finishedEarly.ShouldBeFalse("ApplyAsync must wait for the advisory lock");
            (await TableCountAsync(database)).ShouldBe(0);
            await using (var release = new NpgsqlCommand("SELECT pg_advisory_unlock(hashtext(@name))", holder))
            {
                release.Parameters.AddWithValue("name", PostgresBlobSchema.LOCK_NAME);
                await release.ExecuteNonQueryAsync();
            }
            await Bounded.AwaitAsync(apply, "ApplyAsync after the lock was released");
            (await TableCountAsync(database)).ShouldBe(1);
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    // ApplyAsync is queued on the lock once pg_locks shows an advisory lock of this database that is not granted.
    private static async Task WaitUntilSomeoneWaitsOnAnAdvisoryLockAsync(string database)
    {
        await using var observer = new NpgsqlConnection(database);
        await observer.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())", observer);
        await Bounded.UntilAsync(async () => (long)(await command.ExecuteScalarAsync())! > 0, "ApplyAsync waiting on the advisory lock");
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
