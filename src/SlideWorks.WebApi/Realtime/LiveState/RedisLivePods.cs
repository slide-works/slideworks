using StackExchange.Redis;

namespace SlideWorks.WebApi.Realtime.LiveState;

// Redis TTLs run on real time, so the waits, polls and timers that keep them alive do too (TimeProvider.System), whatever
// clock the app is given: a fake clock that stood still would let every lease lapse.
// ILivePods on Redis: a key per pod with the heartbeat TTL, renewed by the loop StartAsync begins. A pod that stops renewing
// (died, or cut off from Redis) drops out of AliveAsync when its TTL lapses. Pipelined EXISTS, no KEYS or SCAN.
public sealed class RedisLivePods(RedisCalls redis, LivePodsTiming timing, ILogger<RedisLivePods> logger) : ILivePods, IHostedService
{
    private CancellationTokenSource? _stopping;
    private Task _loop = Task.CompletedTask;

    public string Id { get; } = Guid.NewGuid().ToString("N");

    public async Task<IReadOnlySet<string>> AliveAsync(IReadOnlyCollection<string> podIds)
    {
        var ids = podIds.Distinct(StringComparer.Ordinal).ToList();
        var exists = await redis.RunAsync(db => Task.WhenAll(ids.Select(id => db.KeyExistsAsync(KeyOf(id)))));
        return ids.Where((_, i) => exists[i]).ToHashSet(StringComparer.Ordinal);
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await BeatAsync();
        var stopping = new CancellationTokenSource();
        _loop = Task.Run(() => LoopAsync(stopping.Token), CancellationToken.None);
        _stopping = stopping;
    }

    // Stops renewing without deleting the key: the pod is gone from AliveAsync when the TTL lapses, as after a crash.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        // A host disposed while it stops calls this twice at once: one call takes the source, and both wait for the loop.
        using var stopping = Interlocked.Exchange(ref _stopping, null);
        if (stopping is not null)
        {
            await stopping.CancelAsync();
        }
        await _loop;
    }

    private RedisKey KeyOf(string podId) => redis.KeyOf($"pod:{podId}");

    private async Task LoopAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(timing.Every, TimeProvider.System);
        try
        {
            while (await timer.WaitForNextTickAsync(ct))
            {
                await BeatAsync();
            }
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }

    private async Task BeatAsync()
    {
        try
        {
            await redis.RunAsync(db => db.StringSetAsync(KeyOf(Id), "1", timing.Ttl));
        }
        catch (LiveUnavailableException e)
        {
            logger.LogWarning(e, "Pod heartbeat could not reach Redis; this pod drops out of the alive set if it stays unreachable.");
        }
    }
}
