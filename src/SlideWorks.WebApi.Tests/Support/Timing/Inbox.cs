namespace SlideWorks.WebApi.Tests.Support.Timing;

// Messages a connection's callbacks deliver (on SignalR's threads) and a test waits for. Add is thread-safe; FirstAsync waits on
// a TaskCompletionSource that each Add completes, so there is no polling and no sleep, and the wait is bounded by Gate.DefaultLimit.
// Messages are kept, so a message that arrived before the test asked for it still counts.
public sealed class Inbox<T>
{
    private readonly Lock _lock = new();
    private readonly List<T> _items = [];
    private TaskCompletionSource _arrived = NewArrival();

    public void Add(T item)
    {
        TaskCompletionSource arrived;
        lock (_lock)
        {
            _items.Add(item);
            arrived = _arrived;
            _arrived = NewArrival();
        }
        arrived.TrySetResult();
    }

    // A copy of what has arrived so far.
    public IReadOnlyList<T> Snapshot()
    {
        lock (_lock)
        {
            return [.. _items];
        }
    }

    // The first message, now or later, that satisfies the check. TimeoutException after Gate.DefaultLimit.
    public async Task<T> FirstAsync(Func<T, bool> match, string because)
    {
        var seen = 0;
        var expired = Task.Delay(Gate.DefaultLimit);
        while (true)
        {
            Task next;
            lock (_lock)
            {
                for (; seen < _items.Count; seen++)
                {
                    if (match(_items[seen]))
                    {
                        return _items[seen];
                    }
                }
                next = _arrived.Task;
            }
            if (await Task.WhenAny(next, expired) == expired)
            {
                throw new TimeoutException($"No message after {Gate.DefaultLimit.TotalSeconds:0.#} s: {because}");
            }
        }
    }

    private static TaskCompletionSource NewArrival() => new(TaskCreationOptions.RunContinuationsAsynchronously);
}
