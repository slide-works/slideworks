using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using ShipLean.Backups.Schedule;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// Each test gets a host of its own, since the settings are one row, with a temporary folder no other host sweeps. The
// package's schedule is taken out, so stepping the clock never starts a run.
public abstract class AdminBackupsFixture
{
    protected const string ROUTE = "/api/admin/backups";

    protected const string PASSPHRASE = "made-up passphrase one";

    protected const string SECRET_KEY = "made-up-secret-key-0001";

    protected const string DAILY = "0 9 * * *";

    private readonly List<HttpClient> _clients = [];
    private readonly List<string> _folders = [];
    private string _dbPath = null!;

    protected WebApplicationFactory<ApiMarker> Factory { get; private set; } = null!;

    // Ten in the morning UTC of a day to come, so a daily 09:00 run is next "tomorrow at 09:00".
    protected FakeTimeProvider Clock { get; private set; } = null!;

    protected HttpClient Admin { get; private set; } = null!;

    // A further change to the host's services, for the tests that stand something in.
    protected virtual void Configure(IServiceCollection services)
    {
    }

    [SetUp]
    public void StartHost()
    {
        _dbPath = TestAppFactory.NewDatabasePath();
        if (!TestDb.IsPostgres)
        {
            SqliteTemplate.WriteTo(_dbPath);
        }

        var settings = PgTools.Settings();
        _folders.Add(settings[PgTools.TEMP_SETTING]!);
        var today = new DateTimeOffset(TimeProvider.System.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero);
        Clock = new FakeTimeProvider(today.AddDays(1).AddHours(10));
        Factory = TestAppFactory.Create(
            _dbPath, Clock, new Dictionary<string, string?>(settings),
            configureServices: services =>
            {
                services.Remove(services.Single(d =>
                    d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(BackupScheduleService)));
                Configure(services);
            });
        Admin = ClientFor(TestUser.Ada);
    }

    [TearDown]
    public void DisposeHost()
    {
        Admin.Dispose();
        _clients.ForEach(client => client.Dispose());
        _clients.Clear();
        Factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
        _folders.ForEach(folder => Directory.Delete(folder, recursive: true));
        _folders.Clear();
    }

    protected HttpClient ClientFor(TestUser user)
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
        if (!user.IsAnonymous)
        {
            client.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, user.Email);
        }

        _clients.Add(client);
        return client;
    }

    protected string NewFolder()
    {
        var folder = Directory.CreateDirectory($"/tmp/slideworks-backup-tests-{Guid.NewGuid():N}").FullName;
        _folders.Add(folder);
        return folder;
    }

    protected static object FolderDestination(string? path) => new { provider = "folder", folder = new { path } };

    protected static object S3Destination(
        string bucket = "example-backups", string? prefix = "slideworks/", string? accessKeyId = "AKIAEXAMPLE",
        string? secretKey = SECRET_KEY, string? endpointUrl = "https://s3.example.com") => new
        {
            provider = "s3",
            s3 = new { region = "us-east-1", endpointUrl, bucket, prefix, forcePathStyle = true, accessKeyId, secretKey },
        };

    protected static object Settings(object? destination, string? passphrase = PASSPHRASE) =>
        new { enabled = true, destination, cron = DAILY, keep = 14, passphrase };

    protected async Task<JsonElement> ViewAsync() => await Admin.GetFromJsonAsync<JsonElement>(ROUTE);

    protected static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.ShouldBeTrue(body);
        return JsonDocument.Parse(body).RootElement;
    }

    protected static async Task<(HttpStatusCode Status, string? Error)> RefusalAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, JsonDocument.Parse(body).RootElement.GetProperty("error").GetString());
    }

    // The page's state line.
    protected async Task<(string? State, string? Detail, bool CanRun)> StatusAsync()
    {
        var view = await ViewAsync();
        return (
            view.GetProperty("state").GetString(), view.GetProperty("detail").GetString(), view.GetProperty("canRun").GetBoolean());
    }

    protected async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> use)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await use(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    // Signs the admin in, and says who they are.
    protected async Task<Guid> AdminIdAsync()
    {
        await ViewAsync();
        return await WithDbAsync(db => db.Users.Where(u => u.Email == TestUser.Ada.Email).Select(u => u.Id).SingleAsync());
    }

    // Saved as of the clock's time, past the API, so a test picks exactly what is there.
    protected Task SaveSettingsAsync(bool enabled = true, string? secretKey = null) =>
        Factory.Services.GetRequiredService<IBackupSettings>().SaveAsync(
            enabled,
            secretKey is null
                ? new BackupDestinationConfig("folder", null, new FolderDestinationConfig("/mnt/share/slideworks"))
                : new BackupDestinationConfig(
                    "s3",
                    new S3DestinationConfig("us-east-1", "https://s3.example.com", "example-backups", "slideworks/", true, "AKIAEXAMPLE", secretKey)),
            DAILY, 14, PASSPHRASE, default);

    // As if the keys that protected the saved secrets were gone.
    protected Task LoseTheKeysAsync() => WithDbAsync(db =>
        db.BackupSettings.ExecuteUpdateAsync(set => set.SetProperty(r => r.Passphrase, "not-protected")));

    // A run as the package would have left it. It took 12 seconds unless it is still running.
    protected Task AddRunAsync(
        BackupRunState state, TimeSpan ago, string? requestedBy = null, string? error = null, long? bytes = null,
        int? copied = null, int? missing = null, bool pruned = false)
    {
        var started = Clock.GetUtcNow() - ago;
        var run = new BackupRun(
            Guid.NewGuid(), requestedBy is null ? BackupTriggerKind.Scheduled : BackupTriggerKind.Manual, state, null, started,
            state == BackupRunState.Running ? null : started.AddSeconds(12), requestedBy, 1, bytes is null ? null : "a-key", bytes,
            copied, null, missing, error, pruned ? started : null, "a-host", "a-destination");
        return WithDbAsync(db =>
        {
            db.BackupRuns.Add(BackupRunRow.From(run));
            return db.SaveChangesAsync();
        });
    }
}
