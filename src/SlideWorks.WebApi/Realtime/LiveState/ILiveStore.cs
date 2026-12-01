namespace SlideWorks.WebApi.Realtime.LiveState;

// Live state every pod sees (C5): JSON values with a version, counters, hashes and sets, each write carrying a TTL that it
// refreshes. Keys are relative (<area>:<id>, see LiveKeys). A value is serialised on write, so a caller always gets a copy.
// Redis implementations throw LiveUnavailableException when the server is unreachable or too slow, never a Redis exception.
public interface ILiveStore
{
    Task<LiveValue<T>?> GetAsync<T>(string key);

    // Returns the new version.
    Task<long> SetAsync<T>(string key, T value, TimeSpan ttl);

    Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl);

    // Writes only when the stored version is expectedVersion (0: the key is absent).
    Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl);

    // CompareAndSetAsync that returns the version it wrote, or 0 when refused. A version is not the old one plus one (the stores
    // issue each from one counter that is never reused), so a holder that writes again on its own state takes it from here.
    // The default reads it back after the write; the stores override it to return it atomically.
    async Task<long> CompareAndSetVersionAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        => await CompareAndSetAsync(key, expectedVersion, value, ttl) ? (await GetAsync<T>(key))?.Version ?? 0 : 0;

    Task<bool> DeleteAsync(string key);

    Task<long> IncrementAsync(string key, long delta, TimeSpan ttl);

    Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl);

    Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key);

    // Reads and deletes the hash in one step: an increment either lands in this result or in the next one.
    Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key);

    // True when the member was not in the set.
    Task<bool> SetAddAsync(string key, string member, TimeSpan ttl);

    Task<bool> SetRemoveAsync(string key, string member);

    Task<IReadOnlyList<string>> SetMembersAsync(string key);

    Task<long> SetCountAsync(string key);
}
