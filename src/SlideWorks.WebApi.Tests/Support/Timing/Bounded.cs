namespace SlideWorks.WebApi.Tests.Support.Timing;

// Waits that always end: a task that does not finish within the bound throws TimeoutException, so a hung test fails with a
// message and never hangs the run. (Task.Wait* blocks, AG0032; this awaits.)
public static class Bounded
{
    public static readonly TimeSpan DefaultLimit = TimeSpan.FromSeconds(30);

    private static readonly TimeSpan PollEvery = TimeSpan.FromMilliseconds(20);

    public static async Task AwaitAsync(Task task, string what, TimeSpan? limit = null)
    {
        var bound = limit ?? DefaultLimit;
        if (await Task.WhenAny(task, Task.Delay(bound)) != task)
        {
            throw new TimeoutException($"{what} did not finish within {bound.TotalSeconds:0.#} seconds.");
        }
        await task;
    }

    // Asks until the condition holds, at most for the bound. A readiness check only: it proves nothing is slow.
    public static async Task UntilAsync(Func<Task<bool>> condition, string what, TimeSpan? limit = null)
    {
        var bound = limit ?? DefaultLimit;
        var attempts = (int)Math.Ceiling(bound / PollEvery);
        while (!await condition())
        {
            if (--attempts <= 0)
            {
                throw new TimeoutException($"{what} did not happen within {bound.TotalSeconds:0.#} seconds.");
            }
            await Task.Delay(PollEvery);
        }
    }
}
