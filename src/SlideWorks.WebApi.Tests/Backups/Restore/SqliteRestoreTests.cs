using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using ShipLean.Backups.Runs;
using ShipLean.Backups.Schedule;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Identity;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Restore;

// A SQLite server is lost and comes back from its backup, by the restore guide's steps.
[TestFixture]
[SqliteOnly("the database is a file and the sign-in keys are a folder beside it")]
public class SqliteRestoreTests
{
    private string _root = "";

    [SetUp]
    public void CreateRoot() => _root = RestoreSeed.NewFolder();

    [TearDown]
    public void DeleteRoot() => Directory.Delete(_root, recursive: true);

    [Test]
    public async Task Restore_WhenSqliteWithAFolder_ShouldBringBackDecksFilesAndSessions()
    {
        var clock = new FakeTimeProvider(TimeProvider.System.GetUtcNow());
        var destination = Folder("share");
        RestoreSeed.Seeded seeded;
        string cookie;
        string downloaded;
        using (var lost = new RestoreSeed.Server(RestoreSeed.NewFolder(), clock))
        {
            seeded = await RestoreSeed.SeedAsync(lost);
            cookie = await SessionCookies.ForAsync(lost.Factory, TestUser.Ada);
            await RestoreSeed.ShouldServeAsync(lost.WithCookie(cookie), seeded);
            var stored = await RestoreSeed.BackUpAsync(lost, destination);
            downloaded = RestoreSeed.Download(destination, stored, Folder("backup"));
        }

        var restore = Folder("restore");
        var archive = Path.Combine(restore, "backup.tar");
        await RestoreSeed.DecryptAsync(downloaded, archive);
        await RestoreSeed.UnpackAsync(archive, restore);
        var root = RestoreSeed.NewFolder();
        var data = Directory.CreateDirectory(Path.Combine(root, "data")).FullName;
        var database = Path.Combine(data, "slide-works.db");
        Copy(Path.Combine(restore, "folders", "slide-works-keys"), Path.Combine(data, "slide-works-keys"));
        File.Copy(Path.Combine(restore, "database.sqlite"), database);
        (await ScalarAsync(database, "PRAGMA integrity_check")).ShouldBe("ok");
        // The run that made the backup was still going when the database was copied.
        (await ScalarAsync(database, "SELECT \"State\" FROM \"BackupRuns\"")).ShouldBe("Running");
        await ScalarAsync(database, "UPDATE \"BackupSettings\" SET \"Enabled\" = 0");
        var output = await RestoreSeed.RestoreBlobsAsync(downloaded, new() { ["SLIDEWORKS_DATA_PATH"] = data });
        output.ShouldContain("Restored 3, skipped 0");

        var commands = new SqlCommandCounter();
        var later = new FakeTimeProvider(clock.GetUtcNow().AddHours(1));
        using var server = new RestoreSeed.Server(root, later, configure: commands.AddTo);

        using (var stranger = await server.Anonymous().GetAsync("/api/me"))
        {
            stranger.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }

        var admin = server.WithCookie(cookie);
        await RestoreSeed.ShouldServeAsync(admin, seeded);
        var saved = await server.Services.GetRequiredService<IBackupSettings>().ReadAsync(default);
        saved!.SecretsReadable.ShouldBeTrue();
        saved.Passphrase.ShouldBe(RestoreSeed.PASSPHRASE);
        await ShouldCloseTheRunAndStartNoneAsync(server, commands);
        var view = await admin.GetFromJsonAsync<JsonElement>(RestoreSeed.ROUTE);
        view.GetProperty("state").GetString().ShouldNotBeOneOf("running", "locked");
        view.GetProperty("canRun").GetBoolean().ShouldBeTrue();
        RestoreSeed.StoredIn(destination).ShouldNotBeNull();
    }

    // The same check, on a folder install first, so that finding nothing on S3 means something.
    [Test]
    public async Task Backup_WhenFilesAreOnS3_ShouldHoldNoneOfThem()
    {
        var folderInstall = await FilesInTheArchiveAsync("folder-install", null);
        var bucket = await S3Server.NewBucketAsync();
        var s3Install = await FilesInTheArchiveAsync(
            "s3-install", new() { [BlobStoreServices.S3_CONNECTION] = S3Server.ToSetting(bucket) });

        folderInstall.Seeded.ShouldBe(3);
        folderInstall.Found.Count.ShouldBe(3, string.Join(", ", folderInstall.Entries));
        s3Install.Seeded.ShouldBe(3);
        s3Install.Entries.ShouldContain("database.sqlite");
        s3Install.Found.ShouldBeEmpty();
    }

    // Writers go on while the database is copied: the copy is whole, and no write fails.
    [Test]
    public async Task Run_WhenTheAppIsWriting_ShouldStillRestore()
    {
        var clock = new FakeTimeProvider(TimeProvider.System.GetUtcNow());
        var destination = Folder("share");
        var written = 0;
        var atCopyStart = -1;
        var atCopyEnd = -1;
        string downloaded;
        using (var busy = new RestoreSeed.Server(
            RestoreSeed.NewFolder(), clock,
            configure: services => WatchedDatabase.Wrap(
                services, () => atCopyStart = Volatile.Read(ref written), () => atCopyEnd = Volatile.Read(ref written))))
        {
            // Large enough that the copy takes far longer than a write.
            await ScalarAsync(
                busy.DatabasePath,
                "CREATE TABLE \"Filler\" (\"Bytes\" BLOB); WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i + 1 FROM n WHERE i < 100) "
                + "INSERT INTO \"Filler\" SELECT randomblob(1048576) FROM n");
            var admin = busy.SignedInAs(TestUser.Ada);
            await RestoreSeed.JsonAsync(await admin.PutAsJsonAsync(RestoreSeed.ROUTE, RestoreSeed.Settings(destination, enabled: false)));
            using var stop = new CancellationTokenSource();
            var writer = busy.SignedInAs(TestUser.Ada);
            var writing = Task.Run(async () =>
            {
                while (!stop.IsCancellationRequested)
                {
                    await RestoreSeed.JsonAsync(await writer.PostAsJsonAsync("/api/decks", new { title = $"Deck {written + 1}" }));
                    Interlocked.Increment(ref written);
                }
            });
            try
            {
                await Bounded.UntilAsync(() => Task.FromResult(Volatile.Read(ref written) >= 3), "the first writes");
                await RestoreSeed.JsonAsync(await admin.PostAsync($"{RestoreSeed.ROUTE}/run", null));
                var run = await RestoreSeed.FinishedRunAsync(admin);
                run.GetProperty("message").GetString().ShouldBeNull();
                run.GetProperty("result").GetString().ShouldBe("done");
            }
            finally
            {
                await stop.CancelAsync();
                await writing;
            }

            downloaded = RestoreSeed.Download(destination, RestoreSeed.StoredIn(destination), Folder("backup"));
        }

        (atCopyEnd - atCopyStart).ShouldBeGreaterThan(0, "no write was committed while the copy was made");
        var restore = Folder("restore");
        var archive = Path.Combine(restore, "backup.tar");
        await RestoreSeed.DecryptAsync(downloaded, archive);
        await RestoreSeed.UnpackAsync(archive, restore);
        var database = Path.Combine(restore, "database.sqlite");

        (await ScalarAsync(database, "PRAGMA integrity_check")).ShouldBe("ok");
        var decks = long.Parse(await ScalarAsync(database, "SELECT count(*) FROM \"Decks\" WHERE \"Title\" LIKE 'Deck %'"));
        decks.ShouldBeGreaterThanOrEqualTo(atCopyStart);
        decks.ShouldBeLessThanOrEqualTo(written);
    }

    // The restored row of the run that made the backup is closed by the package, and with the schedule switched off no
    // run follows, even days past the next scheduled time.
    private static async Task ShouldCloseTheRunAndStartNoneAsync(RestoreSeed.Server server, SqlCommandCounter commands)
    {
        var runs = server.Services.GetRequiredService<IBackupRunStore>();
        int Looks() => commands.Texts.Count(sql => sql.Contains("\"BackupSettings\"", StringComparison.Ordinal));
        async Task NextLookAsync()
        {
            var before = Looks();
            await Bounded.UntilAsync(
                () =>
                {
                    server.Clock.Advance(BackupScheduleService.PollInterval);
                    return Task.FromResult(Looks() > before);
                },
                "the schedule's next look");
        }

        server.Clock.Advance(TimeSpan.FromDays(2));
        await Bounded.UntilAsync(
            async () =>
            {
                server.Clock.Advance(BackupScheduleService.PollInterval);
                return (await runs.RecentAsync(5, default)).All(run => run.State != BackupRunState.Running);
            },
            "the restored run to be closed");
        for (var look = 0; look < 5; look++)
        {
            await NextLookAsync();
        }

        var only = (await runs.RecentAsync(5, default)).ShouldHaveSingleItem();
        only.State.ShouldBe(BackupRunState.Failed);
        only.Error.ShouldBe(AbandonedRuns.Error);
    }

    private async Task<(int Seeded, IReadOnlyList<string> Entries, IReadOnlyList<string> Found)> FilesInTheArchiveAsync(
        string name, Dictionary<string, string?>? more)
    {
        var destination = Folder($"{name}-share");
        using var server = new RestoreSeed.Server(
            RestoreSeed.NewFolder(), new FakeTimeProvider(TimeProvider.System.GetUtcNow()), more: more);
        var seeded = await RestoreSeed.SeedAsync(server);
        var stored = await RestoreSeed.BackUpAsync(server, destination);
        var restore = Folder($"{name}-restore");
        var archive = Path.Combine(restore, "backup.tar");
        await RestoreSeed.DecryptAsync(stored, archive);
        var entries = await RestoreSeed.UnpackAsync(archive, restore);
        // By content as well as by place, so a file under any other name is still found.
        var uploaded = seeded.Files.Values.Select(RestoreSeed.Hash).ToHashSet();
        var found = entries
            .Where(entry => entry.StartsWith("files/", StringComparison.Ordinal)
                || uploaded.Contains(RestoreSeed.Hash(File.ReadAllBytes(Path.Combine(restore, entry)))))
            .ToList();
        return (seeded.Files.Count, entries, found);
    }

    private string Folder(string name) => Directory.CreateDirectory(Path.Combine(_root, name)).FullName;

    private static void Copy(string from, string to)
    {
        Directory.CreateDirectory(to);
        var files = Directory.GetFiles(from);
        files.ShouldNotBeEmpty();
        foreach (var file in files)
        {
            File.Copy(file, Path.Combine(to, Path.GetFileName(file)));
        }
    }

    // One statement against a database file, as the sqlite3 command the guide gives would run it.
    private static async Task<string> ScalarAsync(string database, string sql)
    {
        await using var connection = new SqliteConnection(
            new SqliteConnectionStringBuilder { DataSource = database, Pooling = false }.ConnectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        return Convert.ToString(await command.ExecuteScalarAsync()) ?? "";
    }

    // The app's own database copy, made into a file first so that the moment it is complete can be told apart from the
    // time the rest of the run takes to read it.
    private sealed class WatchedDatabase(IBackupDatabase inner, Action starting, Action copied) : IBackupDatabase
    {
        public string Extension => inner.Extension;

        public static void Wrap(IServiceCollection services, Action starting, Action copied)
        {
            var real = services.Single(descriptor => descriptor.ServiceType == typeof(IBackupDatabase));
            services.Remove(real);
            services.AddSingleton<IBackupDatabase>(
                provider => new WatchedDatabase((IBackupDatabase)real.ImplementationFactory!(provider), starting, copied));
        }

        public async Task CopyAsync(Stream output, CancellationToken cancellationToken)
        {
            await using var copy = new FileStream(
                Path.Combine(Path.GetTempPath(), $"slideworks-watched-{Guid.NewGuid():N}"), FileMode.CreateNew,
                FileAccess.ReadWrite, FileShare.None, 65536, FileOptions.DeleteOnClose | FileOptions.Asynchronous);
            starting();
            await inner.CopyAsync(copy, cancellationToken);
            copied();
            copy.Position = 0;
            await copy.CopyToAsync(output, cancellationToken);
        }
    }
}
