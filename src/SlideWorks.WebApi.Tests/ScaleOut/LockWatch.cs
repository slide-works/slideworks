using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's view of its own lock entries: armed, it completes when the pod next asks for a lock whose name starts with the prefix.
// Entering Acquire while another holder has the lease is the pod being queued behind it (the lease cannot be granted before the
// holder lets go), so a test can wait for it instead of sleeping.
public sealed class LockWatch
{
    private readonly Lock _lock = new();
    private string? _prefix;
    private TaskCompletionSource? _entered;

    public Task ArmAsync(string prefix)
    {
        lock (_lock)
        {
            _prefix = prefix;
            _entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            return _entered.Task;
        }
    }

    public void Entered(string name)
    {
        lock (_lock)
        {
            if (_prefix is { } prefix && name.StartsWith(prefix, StringComparison.Ordinal))
            {
                _entered!.TrySetResult();
            }
        }
    }
}

public sealed class WatchedLiveLocks(ILiveLocks inner, LockWatch watch) : ILiveLocks
{
    public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        watch.Entered(name);
        return inner.AcquireAsync(name, ct);
    }
}
