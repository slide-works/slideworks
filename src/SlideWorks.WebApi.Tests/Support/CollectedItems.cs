namespace SlideWorks.WebApi.Tests.Support;

// Items a fake collects, in order, that a test can wait on without a delay: WhenAsync completes as soon as the items
// satisfy the condition (at once when they already do). The test's own timeout ends a wait that never completes.
public sealed class CollectedItems<T>
{
    private readonly Lock _gate = new();
    private readonly List<T> _items = [];
    private readonly List<(Func<IReadOnlyList<T>, bool> Condition, TaskCompletionSource Done)> _waiting = [];

    public IReadOnlyList<T> Items
    {
        get
        {
            lock (_gate)
            {
                return [.. _items];
            }
        }
    }

    public void Add(T item)
    {
        List<TaskCompletionSource> ready = [];
        lock (_gate)
        {
            _items.Add(item);
            ready.AddRange(_waiting.Where(waiter => waiter.Condition(_items)).Select(waiter => waiter.Done));
            _waiting.RemoveAll(waiter => ready.Contains(waiter.Done));
        }
        ready.ForEach(done => done.TrySetResult());
    }

    public Task WhenAsync(Func<IReadOnlyList<T>, bool> condition)
    {
        lock (_gate)
        {
            if (condition(_items))
            {
                return Task.CompletedTask;
            }
            var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _waiting.Add((condition, done));
            return done.Task;
        }
    }
}
