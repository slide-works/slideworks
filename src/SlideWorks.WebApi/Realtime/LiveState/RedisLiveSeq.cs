using StackExchange.Redis;

namespace SlideWorks.WebApi.Realtime.LiveState;

// ILiveSeq on Redis: INCR, then raised to the wall-clock ms when lower, in one script. The key never expires (C5's one
// exception to the TTL rule).
public sealed class RedisLiveSeq(RedisCalls redis, TimeProvider clock) : ILiveSeq
{
    private const string NEXT = "local n = redis.call('INCR', KEYS[1]) local floor = tonumber(ARGV[1]) if n < floor then redis.call('SET', KEYS[1], floor) n = floor end return n";

    public Task<long> NextAsync(string scope)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(NEXT, [(RedisKey)redis.KeyOf($"seq:{scope}")], [clock.GetUtcNow().ToUnixTimeMilliseconds()]));
}
