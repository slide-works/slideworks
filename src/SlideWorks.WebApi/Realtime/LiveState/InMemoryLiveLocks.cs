namespace SlideWorks.WebApi.Realtime.LiveState;

// ILiveLocks for one process: a gate per name. There is no other pod to die, so there is no lease to renew.
public sealed class InMemoryLiveLocks(TimeProvider clock, LiveLockTiming timing) : ILiveLocks
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, SemaphoreSlim> _semaphores = new(StringComparer.Ordinal);

    public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();
        var semaphore = SemaphoreOf(name);
        using var limit = new CancellationTokenSource(timing.WaitLimit, clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, limit.Token);
        try
        {
            await semaphore.WaitAsync(linked.Token);
        }
        catch (OperationCanceledException) when (limit.IsCancellationRequested && !ct.IsCancellationRequested)
        {
            throw new LiveUnavailableException($"Waited {timing.WaitLimit.TotalSeconds:0.#} s for lock {name}.", null);
        }
        return new Held(semaphore);
    }

    private SemaphoreSlim SemaphoreOf(string name)
    {
        lock (_gate)
        {
            if (!_semaphores.TryGetValue(name, out var semaphore))
            {
                semaphore = new SemaphoreSlim(1, 1);
                _semaphores[name] = semaphore;
            }
            return semaphore;
        }
    }

    private sealed class Held(SemaphoreSlim semaphore) : IAsyncDisposable
    {
        private int _released;

        public ValueTask DisposeAsync()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0)
            {
                semaphore.Release();
            }
            return ValueTask.CompletedTask;
        }
    }
}
