using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;
using StackExchange.Redis;

namespace SlideWorks.WebApi.Tests.LiveState;

// For the two things that can only be seen on Redis's own clock: a key's TTL passing and a pod's heartbeat lapsing.
// On the Redis tier the wait is notification-driven: the fixture turns on keyspace expiry events once (CONFIG SET
// notify-keyspace-events adds Ex to whatever is set) and subscribes to them, so a re-read happens when Redis says some key
// expired, not in a spin. Redis expires keys lazily and in a background cycle, and a condition that is not itself a key's
// expiry raises no event, so each wait is also capped by SAFETY_PACE; that cap is the pace of the fallback and never the
// only trigger. When the server refuses CONFIG SET (a managed server), or the run is not on Redis (a Postgres-only condition
// such as an advisory-lock queue), the loop is paced by SAFETY_PACE alone, so it never spins. Either way the whole wait is
// bounded by Gate.DefaultLimit, so a change that never comes fails instead of hanging. Waits on anything this process signals
// (a handler running, a lock released) use a TaskCompletionSource and BoundedAsync instead.
public static class Eventually
{
    private static readonly TimeSpan SAFETY_PACE = TimeSpan.FromMilliseconds(250);

    public static async Task HoldsAsync(Func<Task<bool>> condition, string because)
    {
        var expiries = TestDb.UsesRedis ? await ExpiryWatch.GetAsync() : null;
        using var limit = new CancellationTokenSource(Gate.DefaultLimit);
        while (true)
        {
            var seen = expiries?.Count ?? 0;
            if (await condition())
            {
                return;
            }
            if (limit.IsCancellationRequested)
            {
                throw new TimeoutException($"Still not true after {Gate.DefaultLimit.TotalSeconds:0.#} s: {because}");
            }
            try
            {
                await (expiries?.ChangedAsync(seen) ?? Task.CompletedTask).WaitAsync(SAFETY_PACE, limit.Token);
            }
            catch (Exception e) when (e is TimeoutException or OperationCanceledException)
            {
                // The pace elapsed or the limit passed: re-read the condition (the limit is checked above).
            }
        }
    }

    // Keyspace expiry events from the shared Redis server, as a counter a waiter can wait to move.
    private sealed class ExpiryWatch
    {
        private static readonly Lazy<Task<ExpiryWatch?>> Instance = new(StartAsync);
        private readonly Lock _lock = new();
        private TaskCompletionSource _next = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private long _count;

        public long Count
        {
            get
            {
                lock (_lock)
                {
                    return _count;
                }
            }
        }

        public static Task<ExpiryWatch?> GetAsync() => Instance.Value;

        // Completes when an expiry has been seen since the count was `seen`.
        public Task ChangedAsync(long seen)
        {
            lock (_lock)
            {
                return _count != seen ? Task.CompletedTask : _next.Task;
            }
        }

        private static async Task<ExpiryWatch?> StartAsync()
        {
            try
            {
                var multiplexer = await ConnectionMultiplexer.ConnectAsync(RedisServer.ConnectionString);
                var server = multiplexer.GetServers()[0];
                var flags = (await server.ConfigGetAsync("notify-keyspace-events")).FirstOrDefault().Value ?? "";
                if (!flags.Contains('A') && !(flags.Contains('E') && flags.Contains('x')))
                {
                    await server.ConfigSetAsync("notify-keyspace-events", flags + (flags.Contains('E') ? "" : "E") + (flags.Contains('x') ? "" : "x"));
                }
                var watch = new ExpiryWatch();
                await multiplexer.GetSubscriber().SubscribeAsync(RedisChannel.Pattern("__keyevent@*__:expired"), (_, _) => watch.Pulse());
                return watch;
            }
            catch (RedisException)
            {
                return null;
            }
        }

        private void Pulse()
        {
            TaskCompletionSource previous;
            lock (_lock)
            {
                _count++;
                previous = _next;
                _next = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            }
            previous.SetResult();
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
