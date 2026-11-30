using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// A live store with a Gate in front of two points, so a test can hold one pod between a read and the write that depends on it
// and let another pod act in that window. "get-after:<key>" holds the caller after its read of the key has returned;
// "cas-before:<key>" holds it before its compare-and-set; "setadd-before:<key>" holds it before it adds a set member. Every other call, and every key but the armed one, passes straight through.
public sealed class GatedLiveStore(ILiveStore inner, Gate gate) : ILiveStore
{
    public async Task<LiveValue<T>?> GetAsync<T>(string key)
    {
        var value = await inner.GetAsync<T>(key);
        await gate.PassAsync($"get-after:{key}");
        return value;
    }

    public Task<long> SetAsync<T>(string key, T value, TimeSpan ttl) => inner.SetAsync(key, value, ttl);

    public Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl) => inner.SetIfAbsentAsync(key, value, ttl);

    public async Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
    {
        await gate.PassAsync($"cas-before:{key}");
        return await inner.CompareAndSetAsync(key, expectedVersion, value, ttl);
    }

    public async Task<long> CompareAndSetVersionAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
    {
        await gate.PassAsync($"cas-before:{key}");
        return await inner.CompareAndSetVersionAsync(key, expectedVersion, value, ttl);
    }

    public Task<bool> DeleteAsync(string key) => inner.DeleteAsync(key);

    public Task<long> IncrementAsync(string key, long delta, TimeSpan ttl) => inner.IncrementAsync(key, delta, ttl);

    public Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl) => inner.HashIncrementAsync(key, field, delta, ttl);

    public Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key) => inner.HashGetAllAsync(key);

    public Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key) => inner.HashDrainAsync(key);

    public async Task<bool> SetAddAsync(string key, string member, TimeSpan ttl)
    {
        await gate.PassAsync($"setadd-before:{key}");
        return await inner.SetAddAsync(key, member, ttl);
    }

    public Task<bool> SetRemoveAsync(string key, string member) => inner.SetRemoveAsync(key, member);

    public Task<IReadOnlyList<string>> SetMembersAsync(string key) => inner.SetMembersAsync(key);

    public Task<long> SetCountAsync(string key) => inner.SetCountAsync(key);
}
