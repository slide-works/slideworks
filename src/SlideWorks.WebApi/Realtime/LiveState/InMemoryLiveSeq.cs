using System.Collections.Concurrent;

namespace SlideWorks.WebApi.Realtime.LiveState;

// ILiveSeq for one process: the time-floored Interlocked compare-and-swap the poll, Q&A and audience seqs used.
public sealed class InMemoryLiveSeq(TimeProvider clock) : ILiveSeq
{
    private readonly ConcurrentDictionary<string, Last> _scopes = new(StringComparer.Ordinal);

    public Task<long> NextAsync(string scope)
    {
        var last = _scopes.GetOrAdd(scope, _ => new Last());
        var floor = clock.GetUtcNow().ToUnixTimeMilliseconds();
        long current;
        long next;
        do
        {
            current = Interlocked.Read(ref last.Value);
            next = Math.Max(current + 1, floor);
        }
        while (Interlocked.CompareExchange(ref last.Value, next, current) != current);
        return Task.FromResult(next);
    }

    private sealed class Last
    {
        public long Value;
    }
}
