using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// Looks at the schedule when the app has started, so the listener is up for the command's report, and every Interval
// after that, on the injected TimeProvider. It runs whenever the directory is on: with no command there is nothing to
// start, but a run left Running is still finished.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class SyncScheduler(DirectorySettings settings, SyncRunner runner, IHostApplicationLifetime lifetime, TimeProvider clock, ILogger<SyncScheduler> logger)
    : IHostedService, IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    private readonly CancellationTokenSource _stopping = new();
    private CancellationTokenRegistration _started;
    private Task _loop = Task.CompletedTask;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (settings.On)
        {
            _started = lifetime.ApplicationStarted.Register(() => _loop = Task.Run(() => LoopAsync(_stopping.Token), CancellationToken.None));
        }
        return Task.CompletedTask;
    }

    // Waits for a run in progress to be killed and finished.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        await _started.DisposeAsync();
        await _stopping.CancelAsync();
        await _loop;
    }

    public void Dispose() => _stopping.Dispose();

    private async Task LoopAsync(CancellationToken stopping)
    {
        while (!stopping.IsCancellationRequested)
        {
            // Armed before the round, and not a PeriodicTimer, which would replay every period a long round skipped.
            var next = Task.Delay(Interval, clock, stopping);
            try
            {
                await runner.RunDueAsync(stopping);
            }
            catch (Exception e)
            {
                // Nothing may end the loop.
                LogFailure(e.GetType().Name);
            }
            await next.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    // The type only: a message can hold the command.
    private void LogFailure(string exceptionType)
        => logger.LogError("Looking for a due directory sync failed with {ExceptionType}; the next look tries again", exceptionType);
}
