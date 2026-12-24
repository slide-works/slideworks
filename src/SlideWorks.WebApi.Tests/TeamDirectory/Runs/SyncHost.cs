using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

// A host with a team directory and a fake sync command, for tests about when it starts and what a run says. The schedule
// is what is under test, so each test has a host of its own; two hosts on one dbPath are one server before and after a
// restart.
public sealed class SyncHost : IAsyncDisposable
{
    public const string COMMAND = "fetch-teams --secret hunter2";

    private readonly bool _ownsDatabase;
    private readonly string _dbPath;
    private bool _stopped;

    public SyncHost(FakeTimeProvider clock, string? dbPath = null, Dictionary<string, string?>? config = null, Action<IServiceCollection>? services = null, bool realProcess = false)
    {
        _ownsDatabase = dbPath is null;
        _dbPath = dbPath ?? TestAppFactory.NewDatabasePath();
        var settings = new Dictionary<string, string?>(DirectoryOn.Config()) { [DirectorySettings.SYNC_COMMAND] = COMMAND };
        foreach (var (key, value) in config ?? [])
        {
            settings[key] = value;
        }
        Factory = TestAppFactory.Create(_dbPath, clock, settings, configureServices: collection =>
        {
            if (realProcess)
            {
                collection.AddSingleton<ILogger<ShellSyncProcess>>(Stderr);
            }
            else
            {
                collection.AddSingleton<ISyncProcess>(Process);
            }
            collection.AddSingleton<ILogger<SyncRunner>>(Log);
            services?.Invoke(collection);
        });
        _ = Factory.Server;
    }

    public FakeSyncProcess Process { get; } = new();

    public CollectedLogger<SyncRunner> Log { get; } = new();

    // What a real command printed, in a host with realProcess.
    public CollectedLogger<ShellSyncProcess> Stderr { get; } = new();

    public WebApplicationFactory<ApiMarker> Factory { get; }

    public int Port => Factory.Services.GetRequiredService<DirectorySettings>().Port!.Value;

    public SyncRunner Runner => Factory.Services.GetRequiredService<SyncRunner>();

    // A round asked for by hand: whether it started a run. It only returns once that run is over.
    public async Task<bool> RunDueAsync()
    {
        var round = Runner.RunDueAsync(CancellationToken.None);
        await Bounded.AwaitAsync(round, "A look at the schedule");
        return await round;
    }

    // Waits until the runner is done with the run.
    public Task OverAsync(Guid runId)
        => Bounded.AwaitAsync(Log.Messages.WhenAsync(lines => lines.Any(line => line.StartsWith($"Directory sync {runId} is over", StringComparison.Ordinal)
            || line.StartsWith($"Directory sync {runId} failed", StringComparison.Ordinal))), $"The end of run {runId}");

    public Task<JsonElement> ViewAsync() => ViewAsync(Factory);

    public static async Task<JsonElement> ViewAsync(WebApplicationFactory<ApiMarker> factory)
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, TestUser.Ada.Email);
        return await client.GetFromJsonAsync<JsonElement>("/api/admin/directory");
    }

    // Stops the server, as a restart would, and keeps the database.
    public async ValueTask StopAsync()
    {
        if (!_stopped)
        {
            _stopped = true;
            await Factory.DisposeAsync();
        }
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync();
        if (_ownsDatabase)
        {
            TestAppFactory.DeleteDatabase(_dbPath);
        }
    }
}
