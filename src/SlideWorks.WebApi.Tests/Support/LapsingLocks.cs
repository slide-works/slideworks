using System.Collections.Concurrent;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support;

// Locks whose lease the test can take from its holder while the holder is paused: the lock is free for another pod at once, and
// the holder's own release later does nothing (a lease that lapsed under a stalled holder, C5).
public sealed class LapsingLocks(ILiveLocks inner) : ILiveLocks
{
    private readonly ConcurrentDictionary<string, Lease> _held = new();

    public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        var lease = new Lease(await inner.AcquireAsync(name, ct));
        _held[name] = lease;
        return lease;
    }

    public ValueTask LapseAsync(string name) => _held[name].DisposeAsync();

    private sealed class Lease(IAsyncDisposable real) : IAsyncDisposable
    {
        private IAsyncDisposable? _real = real;

        public ValueTask DisposeAsync() => Interlocked.Exchange(ref _real, null)?.DisposeAsync() ?? ValueTask.CompletedTask;
    }
}
