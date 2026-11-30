using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.LiveState;

// For the two things that can only be seen on Redis's own clock: a key's TTL passing and a pod's heartbeat lapsing. Redis
// raises no signal a test can wait on for either (keyspace notifications are server configuration this suite must not change),
// so the condition itself is re-read. There is no fixed sleep or retry interval: each re-read is a Redis round trip, which paces
// the loop, and the whole wait is bounded by Gate.DefaultLimit so a change that never comes fails instead of hanging. Waits on
// anything this process signals (a handler running, a lock released) use a TaskCompletionSource and BoundedAsync instead.
public static class Eventually
{
    public static async Task HoldsAsync(Func<Task<bool>> condition, string because)
    {
        using var limit = new CancellationTokenSource(Gate.DefaultLimit);
        while (!await condition())
        {
            if (limit.IsCancellationRequested)
            {
                throw new TimeoutException($"Still not true after {Gate.DefaultLimit.TotalSeconds:0.#} s: {because}");
            }
        }
    }

    // The task's result, or TimeoutException after Gate.DefaultLimit.
    public static async Task<T> BoundedAsync<T>(this Task<T> task)
    {
        await BoundedAsync((Task)task);
        return await task;
    }

    public static async Task BoundedAsync(this Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit)) != task)
        {
            throw new TimeoutException($"No result after {Gate.DefaultLimit.TotalSeconds:0.#} s.");
        }
        await task;
    }
}
