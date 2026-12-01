using StackExchange.Redis;

namespace SlideWorks.WebApi.Realtime.LiveState;

// ILiveStore on Redis. A value is a hash {v: json, ver: version}; counters, hashes and sets are their native types. Every
// compound step is one Lua script, so it is atomic across pods. No KEYS or SCAN.
public sealed class RedisLiveStore(RedisCalls redis) : ILiveStore
{
    // Relative name; keys are <area>:<id>, so no live key can collide with it.
    private const string VERSION_COUNTER = "ver";

    private const string SET = "local ver = redis.call('INCR', KEYS[2]) redis.call('HSET', KEYS[1], 'v', ARGV[1], 'ver', ver) redis.call('PEXPIRE', KEYS[1], ARGV[2]) return ver";

    private const string SET_IF_ABSENT = "if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end redis.call('HSET', KEYS[1], 'v', ARGV[1], 'ver', redis.call('INCR', KEYS[2])) redis.call('PEXPIRE', KEYS[1], ARGV[2]) return 1";

    private const string COMPARE_AND_SET = "local cur = tonumber(redis.call('HGET', KEYS[1], 'ver') or '0') if cur ~= tonumber(ARGV[3]) then return 0 end local ver = redis.call('INCR', KEYS[2]) redis.call('HSET', KEYS[1], 'v', ARGV[1], 'ver', ver) redis.call('PEXPIRE', KEYS[1], ARGV[2]) return ver";

    private const string INCREMENT = "local n = redis.call('INCRBY', KEYS[1], ARGV[1]) redis.call('PEXPIRE', KEYS[1], ARGV[2]) return n";

    private const string HASH_INCREMENT = "local n = redis.call('HINCRBY', KEYS[1], ARGV[1], ARGV[2]) redis.call('PEXPIRE', KEYS[1], ARGV[3]) return n";

    private const string HASH_DRAIN = "local all = redis.call('HGETALL', KEYS[1]) redis.call('DEL', KEYS[1]) return all";

    private const string SET_ADD = "local added = redis.call('SADD', KEYS[1], ARGV[1]) redis.call('PEXPIRE', KEYS[1], ARGV[2]) return added";

    public Task<LiveValue<T>?> GetAsync<T>(string key)
        => redis.RunAsync(async db =>
        {
            var fields = await db.HashGetAsync(redis.KeyOf(key), ["v", "ver"]);
            return fields[0].IsNull ? null : new LiveValue<T>(LiveJson.Deserialize<T>(fields[0].ToString()), (long)fields[1]);
        });

    public Task<long> SetAsync<T>(string key, T value, TimeSpan ttl)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(SET, ValueKeys(key), [LiveJson.Serialize(value), Millis(ttl)]));

    public Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(SET_IF_ABSENT, ValueKeys(key), [LiveJson.Serialize(value), Millis(ttl)]) == 1);

    public async Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        => await CompareAndSetVersionAsync(key, expectedVersion, value, ttl) != 0;

    public Task<long> CompareAndSetVersionAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(COMPARE_AND_SET, ValueKeys(key), [LiveJson.Serialize(value), Millis(ttl), expectedVersion]));

    public Task<bool> DeleteAsync(string key) => redis.RunAsync(db => db.KeyDeleteAsync(redis.KeyOf(key)));

    public Task<long> IncrementAsync(string key, long delta, TimeSpan ttl)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(INCREMENT, Keys(key), [delta, Millis(ttl)]));

    public Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(HASH_INCREMENT, Keys(key), [field, delta, Millis(ttl)]));

    public Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key)
        => redis.RunAsync(async db => ToCounts(await db.HashGetAllAsync(redis.KeyOf(key))));

    public Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key)
        => redis.RunAsync(async db =>
        {
            var flat = (RedisResult[]?)await db.ScriptEvaluateAsync(HASH_DRAIN, Keys(key)) ?? throw new InvalidOperationException("HGETALL returned no array.");
            var drained = new Dictionary<string, long>(flat.Length / 2);
            for (var i = 0; i + 1 < flat.Length; i += 2)
            {
                drained[flat[i].ToString()] = (long)flat[i + 1];
            }
            return (IReadOnlyDictionary<string, long>)drained;
        });

    public Task<bool> SetAddAsync(string key, string member, TimeSpan ttl)
        => redis.RunAsync(async db => (long)await db.ScriptEvaluateAsync(SET_ADD, Keys(key), [member, Millis(ttl)]) == 1);

    public Task<bool> SetRemoveAsync(string key, string member) => redis.RunAsync(db => db.SetRemoveAsync(redis.KeyOf(key), member));

    public Task<IReadOnlyList<string>> SetMembersAsync(string key)
        => redis.RunAsync(async db => (IReadOnlyList<string>)[.. (await db.SetMembersAsync(redis.KeyOf(key))).Select(m => m.ToString())]);

    public Task<long> SetCountAsync(string key) => redis.RunAsync(db => db.SetLengthAsync(redis.KeyOf(key)));

    private RedisKey[] Keys(string key) => [redis.KeyOf(key)];

    // The key plus the version counter, for the scripts that issue a version.
    private RedisKey[] ValueKeys(string key) => [redis.KeyOf(key), redis.KeyOf(VERSION_COUNTER)];

    private static long Millis(TimeSpan ttl)
        => ttl > TimeSpan.Zero ? (long)Math.Ceiling(ttl.TotalMilliseconds) : throw new ArgumentOutOfRangeException(nameof(ttl), "Every live write carries a TTL.");

    private static IReadOnlyDictionary<string, long> ToCounts(HashEntry[] entries)
        => entries.ToDictionary(e => e.Name.ToString(), e => (long)e.Value);
}
