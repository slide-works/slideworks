using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's view of its own lock traffic under one prefix, from the moment a test arms it. Entering Acquire while another holder
// has the lease is the pod being queued behind it (the lease cannot be granted before the holder lets go), and a lease let go
// is recorded when its handle is disposed. So a test can wait for the first and check the second, instead of sleeping.
public sealed class LockWatch
{
    private readonly Lock _lock = new();
    private string? _prefix;
    private TaskCompletionSource? _entered;
    private bool _released;

    // Completes when the pod next asks for a lock under the prefix.
    public Task ArmAsync(string prefix)
    {
        lock (_lock)
        {
            _prefix = prefix;
            _released = false;
            _entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            return _entered.Task;
        }
    }

    public bool WasReleased
    {
        get
        {
            lock (_lock)
            {
                return _released;
            }
        }
    }

    public void Entered(string name)
    {
        lock (_lock)
        {
            if (Watches(name))
            {
                _entered!.TrySetResult();
            }
        }
    }

    public void Released(string name)
    {
        lock (_lock)
        {
            _released |= Watches(name);
        }
    }

    private bool Watches(string name) => _prefix is { } prefix && name.StartsWith(prefix, StringComparison.Ordinal);
}

public sealed class WatchedLiveLocks(ILiveLocks inner, LockWatch watch) : ILiveLocks
{
    public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        watch.Entered(name);
        return new Watched(await inner.AcquireAsync(name, ct), name, watch);
    }

    private sealed class Watched(IAsyncDisposable held, string name, LockWatch watch) : IAsyncDisposable
    {
        public ValueTask DisposeAsync()
        {
            watch.Released(name);
            return held.DisposeAsync();
        }
    }
}
