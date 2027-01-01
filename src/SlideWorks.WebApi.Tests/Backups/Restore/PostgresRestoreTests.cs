using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Identity;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Restore;

// A Postgres server is lost, database and all, and comes back from its backup into new databases, by the restore
// guide's steps.
[TestFixture]
[NeedsPostgres]
public class PostgresRestoreTests
{
    private readonly List<string> _databases = [];
    private string _root = "";

    [SetUp]
    public void CreateRoot() => _root = RestoreSeed.NewFolder();

    [TearDown]
    public void DropEverything()
    {
        _databases.ForEach(TestDb.Drop);
        _databases.Clear();
        Directory.Delete(_root, recursive: true);
    }

    [Test]
    public async Task Restore_WhenPostgresWithFilesInAnotherDatabase_ShouldBringBackBoth()
    {
        var database = Track(TestDb.Clone());
        var files = Track(TestDb.CreateEmpty());

        var lost = await LoseAsync(database, files);

        lost.Downloaded.ShouldEndWith(".tar.slbk");
        var restore = Folder("restore");
        var archive = Path.Combine(restore, "backup.tar");
        await RestoreSeed.DecryptAsync(lost.Downloaded, archive);
        var entries = await RestoreSeed.UnpackAsync(archive, restore);
        entries.Count(entry => entry.StartsWith("files/", StringComparison.Ordinal)).ShouldBe(3);
        var restored = await RestoreDatabaseAsync(Path.Combine(restore, "database.dump"));
        var restoredFiles = Track(TestDb.CreateEmpty());
        var output = await RestoreSeed.RestoreBlobsAsync(
            lost.Downloaded, new() { [BlobStoreServices.DB_CONNECTION] = restoredFiles });
        output.ShouldContain("Restored 3, skipped 0");

        await ShouldComeBackAsync(lost, restored, restoredFiles);
    }

    [Test]
    public async Task Backup_WhenPostgresWithFilesInTheSameDatabase_ShouldCarryThemInTheDump()
    {
        var database = Track(TestDb.Clone());

        var lost = await LoseAsync(database, database);

        // The database alone: no archive, because the files are rows of it.
        lost.Downloaded.ShouldEndWith(".dump.slbk");
        var dump = Path.Combine(Folder("restore"), "database.dump");
        await RestoreSeed.DecryptAsync(lost.Downloaded, dump);
        var restored = await RestoreDatabaseAsync(dump);

        await ShouldComeBackAsync(lost, restored, restored);
    }

    // A server with its database and its files, seeded, backed up to a folder, and thrown away.
    private async Task<Lost> LoseAsync(string database, string files)
    {
        var clock = new FakeTimeProvider(TimeProvider.System.GetUtcNow());
        var destination = Folder("share");
        Lost lost;
        using (var server = new RestoreSeed.Server(RestoreSeed.NewFolder(), clock, Storage(database, files)))
        {
            var seeded = await RestoreSeed.SeedAsync(server);
            var cookie = await SessionCookies.ForAsync(server.Factory, TestUser.Ada);
            var stored = await RestoreSeed.BackUpAsync(server, destination);
            var downloaded = RestoreSeed.Download(destination, stored, Folder("backup"));
            lost = new Lost(seeded, cookie, downloaded, clock.GetUtcNow());
        }

        TestDb.Drop(database);
        if (files != database)
        {
            TestDb.Drop(files);
        }

        return lost;
    }

    private static async Task ShouldComeBackAsync(Lost lost, string database, string files)
    {
        await ExecuteAsync(database, "UPDATE \"BackupSettings\" SET \"Enabled\" = false");
        var later = new FakeTimeProvider(lost.At.AddHours(1));
        var commands = new SqlCommandCounter();
        using var server = new RestoreSeed.Server(
            RestoreSeed.NewFolder(), later, Storage(database, files), configure: commands.AddTo);

        using (var stranger = await server.Anonymous().GetAsync("/api/me"))
        {
            stranger.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }

        var admin = server.WithCookie(lost.Cookie);
        await RestoreSeed.ShouldServeAsync(admin, lost.Seeded);
        var saved = await server.Services.GetRequiredService<IBackupSettings>().ReadAsync(default);
        saved!.SecretsReadable.ShouldBeTrue();
        saved.Enabled.ShouldBeFalse();
        await RestoreSeed.ShouldCloseTheRunAndStartNoneAsync(server, commands);
        var view = await admin.GetFromJsonAsync<JsonElement>(RestoreSeed.ROUTE);
        view.GetProperty("state").GetString().ShouldNotBeOneOf("running", "locked");
        view.GetProperty("canRun").GetBoolean().ShouldBeTrue();
    }

    private static Dictionary<string, string?> Storage(string database, string files) => new()
    {
        [StorageSettings.DB_CONNECTION] = database,
        [BlobStoreServices.DB_CONNECTION] = files,
    };

    // The guide's step: a new, empty database, and pg_restore into it.
    private async Task<string> RestoreDatabaseAsync(string dump)
    {
        var database = Track(TestDb.CreateEmpty());
        var target = new NpgsqlConnectionStringBuilder(database);
        var start = new ProcessStartInfo(PgTools.PgRestore) { RedirectStandardError = true };
        foreach (var argument in new[] { "--no-owner", "--no-privileges", "--exit-on-error", "-d", target.Database!, dump })
        {
            start.ArgumentList.Add(argument);
        }

        start.Environment["PGHOST"] = target.Host;
        start.Environment["PGPORT"] = target.Port.ToString();
        start.Environment["PGUSER"] = target.Username;
        start.Environment["PGPASSWORD"] = target.Password;
        using var process = Process.Start(start)!;
        var error = await process.StandardError.ReadToEndAsync();
        await process.WaitForExitAsync();
        process.ExitCode.ShouldBe(0, error);
        return database;
    }

    private static async Task ExecuteAsync(string database, string sql)
    {
        await using var dataSource = NpgsqlDataSource.Create(database);
        await using var command = dataSource.CreateCommand(sql);
        (await command.ExecuteNonQueryAsync()).ShouldBe(1);
    }

    private string Track(string database)
    {
        _databases.Add(database);
        return database;
    }

    private string Folder(string name) => Directory.CreateDirectory(Path.Combine(_root, name)).FullName;

    private sealed record Lost(RestoreSeed.Seeded Seeded, string Cookie, string Downloaded, DateTimeOffset At);
}
