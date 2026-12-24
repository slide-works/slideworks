using System.ComponentModel;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// One look at the schedule: starts the command when a run is due, waits for it, and finishes the run when the command
// ended without reporting one. No transaction is open while the command runs, so its report can get in.
[RegisterSingleton(Concrete = true)]
public sealed class SyncRunner(DirectorySettings settings, ISyncProcess process, IServiceScopeFactory scopes, TimeProvider clock, ILogger<SyncRunner> logger)
{
    public const string URL_VARIABLE = "SLIDEWORKS_DIRECTORY_URL";

    public const string RUN_ID_VARIABLE = "SLIDEWORKS_DIRECTORY_RUN_ID";

    // True when this call started a run; it returns once that run is over. stopping kills the command.
    public async Task<bool> RunDueAsync(CancellationToken stopping)
    {
        if (await WithRunsAsync(runs => runs.StartDueAsync()) is not { } id)
        {
            return false;
        }
        logger.LogInformation("Directory sync {RunId} started", id);
        var message = await ExecuteAsync(id, stopping);
        if (await WithRunsAsync(runs => runs.FinishAsync(id, SyncOutcome.Failed(message))))
        {
            logger.LogWarning("Directory sync {RunId} failed: {Reason}", id, message);
        }
        else
        {
            logger.LogInformation("Directory sync {RunId} is over: its result was recorded already", id);
        }
        return true;
    }

    // Runs the command. What to say about the run if the command didn't report it.
    private async Task<string> ExecuteAsync(Guid id, CancellationToken stopping)
    {
        var environment = new Dictionary<string, string>
        {
            [URL_VARIABLE] = $"http://127.0.0.1:{settings.Port}{DirectoryListener.BASE_PATH}",
            [RUN_ID_VARIABLE] = id.ToString(),
        };
        using var deadline = new CancellationTokenSource(settings.SyncTimeout, clock);
        using var kill = CancellationTokenSource.CreateLinkedTokenSource(deadline.Token, stopping);
        try
        {
            var exit = await process.RunAsync(settings.SyncCommand!, environment, kill.Token);
            return exit == 0 ? SyncMessages.NO_REPORT : SyncMessages.ExitCode(exit);
        }
        catch (OperationCanceledException) when (kill.IsCancellationRequested)
        {
            return stopping.IsCancellationRequested ? SyncMessages.SERVER_STOPPED : SyncMessages.TimedOut((int)settings.SyncTimeout.TotalMinutes);
        }
        catch (Win32Exception e)
        {
            LogNotStarted(e.NativeErrorCode);
            return SyncMessages.NOT_STARTED;
        }
    }

    // The error number only: the exception's message can hold the command.
    private void LogNotStarted(int errorCode)
        => logger.LogError("The sync command couldn't be started (error {ErrorCode})", errorCode);

    private async Task<T> WithRunsAsync<T>(Func<SyncRunStore, Task<T>> use)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await use(scope.ServiceProvider.GetRequiredService<SyncRunStore>());
    }
}
