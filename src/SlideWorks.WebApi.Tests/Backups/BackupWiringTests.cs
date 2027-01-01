using System.Diagnostics;
using System.Formats.Tar;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using ShipLean.Backups.Cli;
using ShipLean.Backups.Schedule;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups;

// The package wired to this app: which copy and lock it gets, that a saved setting makes it write an archive that opens,
// and that it stays quiet until then. Each test that needs a host starts its own.
[TestFixture]
public class BackupWiringTests
{
    private const string PASSPHRASE = "made-up passphrase one";

    private readonly List<string> _folders = [];
    private readonly List<WebApplicationFactory<ApiMarker>> _factories = [];
    private readonly List<string> _databases = [];

    [TearDown]
    public void DisposeHosts()
    {
        _factories.ForEach(factory => factory.Dispose());
        _databases.ForEach(TestAppFactory.DeleteDatabase);
        _folders.ForEach(folder => Directory.Delete(folder, recursive: true));
        _factories.Clear();
        _databases.Clear();
        _folders.Clear();
    }

    [Test]
    public void Startup_WhenOnEitherDatabase_ShouldPickItsCopyAndLock()
    {
        var services = StartHost().Services;

        var copy = services.GetRequiredService<IBackupDatabase>().GetType().Name;
        var backupLock = services.GetRequiredService<IBackupLock>().GetType().Name;

        copy.ShouldBe(TestDb.IsPostgres ? "PostgresBackupDatabase" : "SqliteBackupDatabase");
        backupLock.ShouldBe(TestDb.IsPostgres ? "PostgresBackupLock" : "InProcessBackupLock");
    }

    // Outside Development SQLite keeps the sign-in keys in a folder beside the database, which goes into an archive with it.
    [TestCase("Production", true)]
    [TestCase("Development", false)]
    [SqliteOnly("the database copy and the key folder are SQLite's")]
    public async Task Run_WhenSavedToAFolder_ShouldWriteAnArchiveThatOpens(string environment, bool keysInIt)
    {
        var settings = PgTools.Settings();
        _folders.Add(settings[PgTools.TEMP_SETTING]!);
        var factory = StartHost(environment, settings);
        var destination = NewFolder();

        var run = await RunToFolderAsync(factory, destination);
        var opened = await DecryptAsync(destination);

        run.Error.ShouldBeNull();
        run.State.ShouldBe(BackupRunState.Succeeded);
        if (!keysInIt)
        {
            Encoding.ASCII.GetString(await File.ReadAllBytesAsync(opened), 0, 15).ShouldBe("SQLite format 3");
            return;
        }

        var names = await TarNamesAsync(opened);
        names.ShouldContain("database.sqlite");
        names.ShouldContain(name => name.StartsWith("folders/slide-works-keys/", StringComparison.Ordinal));
    }

    [Test]
    public async Task Run_WhenOnPostgres_ShouldWriteADumpPgRestoreCanList()
    {
        if (!TestDb.IsPostgres)
        {
            Assert.Ignore("Postgres only: pg_dump writes the copy.");
        }

        var settings = PgTools.Settings();
        _folders.Add(settings[PgTools.TEMP_SETTING]!);
        var factory = StartHost("Production", settings);
        var destination = NewFolder();

        var run = await RunToFolderAsync(factory, destination);
        var dump = await DecryptAsync(destination);

        run.Error.ShouldBeNull();
        run.State.ShouldBe(BackupRunState.Succeeded);
        var listing = await ListDumpAsync(await DatabaseOfAsync(dump));
        listing.ShouldContain("TABLE DATA public BackupSettings");
        listing.ShouldContain("TABLE DATA public DataProtectionKeys");
    }

    [Test]
    public async Task Services_WhenNothingIsSaved_ShouldStayQuiet()
    {
        var commands = new SqlCommandCounter();
        CapturingLoggerProvider logs = null!;
        var clock = new FakeTimeProvider(TimeProvider.System.GetUtcNow());
        var factory = StartHost(clock: clock, configure: services =>
        {
            commands.AddTo(services);
            logs = CapturingLoggerProvider.Replace<BackupScheduleService>(services);
        });
        var services = factory.Services;
        // The collectors work: a line logged through the schedule's logger is caught, and the schedule's reads are counted.
        services.GetRequiredService<ILogger<BackupScheduleService>>().LogError("probe");
        int Looks() => commands.Texts.Count(sql => sql.Contains("\"BackupSettings\"", StringComparison.Ordinal));
        await Bounded.UntilAsync(() => Task.FromResult(Looks() >= 1), "the schedule's first look");

        for (var minute = 0; minute < 60; minute++)
        {
            var before = Looks();
            await Bounded.UntilAsync(
                () =>
                {
                    clock.Advance(BackupScheduleService.PollInterval);
                    return Task.FromResult(Looks() > before);
                },
                "the schedule's next look");
        }

        logs.Lines.ShouldHaveSingleItem().ShouldEndWith("probe");
        commands.Texts.ShouldNotContain(sql => sql.Contains("INSERT", StringComparison.Ordinal) && sql.Contains("Backup", StringComparison.Ordinal));
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.BackupRuns.CountAsync()).ShouldBe(0);
        (await db.BackupSettings.CountAsync()).ShouldBe(0);
    }

    [Test]
    [SqliteOnly("a database without the tables is a new file")]
    public async Task Startup_WhenMigrationsAreOffAndTheTablesAreMissing_ShouldStillStart()
    {
        var factory = StartHost(settings: new Dictionary<string, string?> { ["SLIDEWORKS_DB_MIGRATE"] = "false" }, migrated: false);

        using var response = await factory.CreateClient().GetAsync("/health");

        response.IsSuccessStatusCode.ShouldBeTrue();
    }

    private static async Task<List<string>> TarNamesAsync(string path)
    {
        await using var file = File.OpenRead(path);
        await using var tar = new TarReader(file);
        var names = new List<string>();
        while (await tar.GetNextEntryAsync() is { } entry)
        {
            names.Add(entry.Name);
        }

        return names;
    }

    // The database of a run's object: the object itself, or the entry of the archive when it holds more than the database.
    private async Task<string> DatabaseOfAsync(string opened)
    {
        var start = new byte[5];
        await using (var file = File.OpenRead(opened))
        {
            await file.ReadExactlyAsync(start);
        }

        if (Encoding.ASCII.GetString(start) == "PGDMP")
        {
            return opened;
        }

        var path = Path.Combine(NewFolder(), "database.dump");
        await using var archive = File.OpenRead(opened);
        await using var tar = new TarReader(archive);
        while (await tar.GetNextEntryAsync() is { } entry)
        {
            if (entry.Name == "database.dump")
            {
                await entry.ExtractToFileAsync(path, overwrite: false);
            }
        }

        return path;
    }

    private static async Task<string> ListDumpAsync(string dump)
    {
        var start = new ProcessStartInfo(PgTools.PgRestore) { RedirectStandardOutput = true, RedirectStandardError = true };
        start.ArgumentList.Add("--list");
        start.ArgumentList.Add(dump);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var error = await process.StandardError.ReadToEndAsync();
        await process.WaitForExitAsync();
        process.ExitCode.ShouldBe(0, error);
        // The listing writes a table's name as it is, without the quotes of the SQL.
        return await output;
    }

    private WebApplicationFactory<ApiMarker> StartHost(
        string environment = "Development", IReadOnlyDictionary<string, string?>? settings = null, FakeTimeProvider? clock = null,
        Action<IServiceCollection>? configure = null, bool migrated = true)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        _databases.Add(dbPath);
        if (migrated && !TestDb.IsPostgres)
        {
            SqliteTemplate.WriteTo(dbPath);
        }

        // A host outside Development needs a render token key of its own.
        var extra = new Dictionary<string, string?> { ["RenderTokens:Key"] = "made-up-render-token-key-of-32-chars-or-more" };
        foreach (var (key, value) in settings ?? new Dictionary<string, string?>())
        {
            extra[key] = value;
        }

        var factory = TestAppFactory.Create(
                dbPath, clock ?? new FakeTimeProvider(TimeProvider.System.GetUtcNow()), extra, configureServices: configure)
            .WithWebHostBuilder(builder => builder.UseEnvironment(environment));
        _factories.Add(factory);
        _ = factory.Server;
        return factory;
    }

    private string NewFolder()
    {
        var folder = Directory.CreateDirectory($"/tmp/slideworks-backup-tests-{Guid.NewGuid():N}").FullName;
        _folders.Add(folder);
        return folder;
    }

    private static async Task<BackupRun> RunToFolderAsync(WebApplicationFactory<ApiMarker> factory, string destination)
    {
        var services = factory.Services;
        await services.GetRequiredService<IBackupSettings>().SaveAsync(
            false, new BackupDestinationConfig("folder", null, new FolderDestinationConfig(destination)), "0 2 * * *", 14, PASSPHRASE,
            default);

        var started = await services.GetRequiredService<IBackupTrigger>().RequestAsync(BackupTriggerKind.Manual, "someone", null, default);

        started.Refusal.ShouldBeNull();
        var runs = services.GetRequiredService<IBackupRunStore>();
        BackupRun finished = null!;
        await Bounded.UntilAsync(
            async () =>
            {
                finished = (await runs.RecentAsync(1, default))[0];
                return finished.State != BackupRunState.Running;
            },
            "the backup run",
            TimeSpan.FromMinutes(2));
        return finished;
    }

    // The one object at the destination, opened by the package's own restore command.
    private async Task<string> DecryptAsync(string destination)
    {
        var stored = Directory.EnumerateFiles(destination, "*", SearchOption.AllDirectories).ShouldHaveSingleItem();
        var opened = Path.Combine(NewFolder(), "opened");
        var error = new StringWriter();
        var configuration = new ConfigurationBuilder().Build();

        var exit = await BackupCli.RunAsync(
            ["decrypt-backup", "--in", stored, "--out", opened], new StringReader(PASSPHRASE), TextWriter.Null, error, configuration,
            new BackupCliOptions(
                SlideWorksBackups.Options, _ => throw new InvalidOperationException("Nothing is restored into a store here."),
                "SLIDEWORKS_BLOB_*", SlideWorksBackups.FilesMode));

        exit.ShouldBe(0, error.ToString());
        return opened;
    }
}
