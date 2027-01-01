using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// A destination that never answers, like a port that accepts and says nothing.
public sealed class SilentDestinations(Silence silence) : IBackupDestinationFactory
{
    private readonly TaskCompletionSource _reached = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource<BackupProbeResult> _never = new();

    // Completes once the silent step has been entered.
    public Task Reached => _reached.Task;

    public IBackupDestination Create(BackupDestinationConfig config) => new FakeDestination(Probe, Dispose);

    private Task<BackupProbeResult> Probe(CancellationToken cancellationToken)
    {
        if (silence == Silence.OnDisposal)
        {
            return Task.FromResult(new BackupProbeResult(true, null, "Answered."));
        }

        _reached.SetResult();
        return silence == Silence.HeedingTheToken ? GiveUpAsync(cancellationToken) : _never.Task;
    }

    private static async Task<BackupProbeResult> GiveUpAsync(CancellationToken cancellationToken)
    {
        await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
        throw new OperationCanceledException(cancellationToken);
    }

    private ValueTask Dispose()
    {
        if (silence != Silence.OnDisposal)
        {
            return ValueTask.CompletedTask;
        }

        _reached.SetResult();
        return new ValueTask(_never.Task);
    }
}
