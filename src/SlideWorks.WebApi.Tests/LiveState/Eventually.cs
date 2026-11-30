using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.LiveState;

// Waits for something Redis does on its own clock (a TTL passing, a heartbeat lapsing), bounded by Gate.DefaultLimit so a
// missing change fails instead of hanging.
public static class Eventually
{
    public static async Task HoldsAsync(Func<Task<bool>> condition, string because)
    {
        using var limit = new CancellationTokenSource(Gate.DefaultLimit);
        try
        {
            while (!await condition())
            {
                await Task.Delay(10, limit.Token);
            }
        }
        catch (OperationCanceledException)
        {
            throw new TimeoutException($"Still not true after {Gate.DefaultLimit.TotalSeconds:0.#} s: {because}");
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
