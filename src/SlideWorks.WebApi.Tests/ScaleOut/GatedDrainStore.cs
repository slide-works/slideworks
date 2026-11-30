using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's live store that holds a hash drain after it has read and deleted the hash and before it returns, so the pod sits
// between the drain and the database write with the taps in its hands. The gate key is "drain-after:<key>". Everything else
// passes straight through.
public sealed class GatedDrainStore(ILiveStore inner, Gate gate) : ILiveStore
{
    public Task<LiveValue<T>?> GetAsync<T>(string key) => inner.GetAsync<T>(key);

    public Task<long> SetAsync<T>(string key, T value, TimeSpan ttl) => inner.SetAsync(key, value, ttl);

    public Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl) => inner.SetIfAbsentAsync(key, value, ttl);

    public Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl) => inner.CompareAndSetAsync(key, expectedVersion, value, ttl);

    public Task<bool> DeleteAsync(string key) => inner.DeleteAsync(key);

    public Task<long> IncrementAsync(string key, long delta, TimeSpan ttl) => inner.IncrementAsync(key, delta, ttl);

    public Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl) => inner.HashIncrementAsync(key, field, delta, ttl);

    public Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key) => inner.HashGetAllAsync(key);

    public async Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key)
    {
        var drained = await inner.HashDrainAsync(key);
        await gate.PassAsync($"drain-after:{key}");
        return drained;
    }

    public Task<bool> SetAddAsync(string key, string member, TimeSpan ttl) => inner.SetAddAsync(key, member, ttl);

    public Task<bool> SetRemoveAsync(string key, string member) => inner.SetRemoveAsync(key, member);

    public Task<IReadOnlyList<string>> SetMembersAsync(string key) => inner.SetMembersAsync(key);

    public Task<long> SetCountAsync(string key) => inner.SetCountAsync(key);
}
