using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Files;

// A host with its own database, data folder and temporary folder that backs up to a folder.
public sealed class BackupHost : IDisposable
{
    public const string PASSPHRASE = "made-up passphrase one";

    private readonly string _dbPath = TestAppFactory.NewDatabasePath();
    private readonly string _temp;

    public BackupHost(Dictionary<string, string?>? more = null, Action<IServiceCollection>? configure = null)
    {
        var settings = new Dictionary<string, string?>(PgTools.Settings());
        _temp = settings[PgTools.TEMP_SETTING]!;
        foreach (var (key, value) in more ?? [])
        {
            settings[key] = value;
        }

        if (!TestDb.IsPostgres)
        {
            SqliteTemplate.WriteTo(_dbPath);
        }

        Factory = TestAppFactory.Create(
            _dbPath, new FakeTimeProvider(TimeProvider.System.GetUtcNow()), settings, configureServices: configure);
        _ = Factory.Server;
        Destination = Directory.CreateDirectory(Path.Combine(_temp, "destination")).FullName;
    }

    public WebApplicationFactory<ApiMarker> Factory { get; }

    public IServiceProvider Services => Factory.Services;

    public string DataPath => TestAppFactory.DataPathFor(_dbPath);

    public string Destination { get; }

    // The one object the run left at the destination.
    public string Stored => Directory.EnumerateFiles(Destination, "*", SearchOption.AllDirectories).ShouldHaveSingleItem();

    public async Task<BackupRun> RunAsync()
    {
        await Services.GetRequiredService<IBackupSettings>().SaveAsync(
            false, new BackupDestinationConfig("folder", null, new FolderDestinationConfig(Destination)), "0 2 * * *", 14,
            PASSPHRASE, default);
        var started = await Services.GetRequiredService<IBackupTrigger>().RequestAsync(BackupTriggerKind.Manual, "someone", null, default);
        started.Refusal.ShouldBeNull();
        var runs = Services.GetRequiredService<IBackupRunStore>();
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

    public void Dispose()
    {
        Factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
        Directory.Delete(_temp, recursive: true);
    }
}
