using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support;

// An ILiveStore with a Gate after GetAsync: the armed key is the stored key, and the held read has already returned its value, so a
// test can land a newer write between a holder's read and its write (a lease lost while paused). Everything else passes through.
public sealed class ReadGatedLiveStore(ILiveStore inner, Gate gate) : ILiveStore
{
    public async Task<LiveValue<T>?> GetAsync<T>(string key)
    {
        var read = await inner.GetAsync<T>(key);
        await gate.PassAsync(key);
        return read;
    }

    public Task<long> SetAsync<T>(string key, T value, TimeSpan ttl) => inner.SetAsync(key, value, ttl);

    public Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl) => inner.SetIfAbsentAsync(key, value, ttl);

    public Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl) => inner.CompareAndSetAsync(key, expectedVersion, value, ttl);

    public Task<bool> DeleteAsync(string key) => inner.DeleteAsync(key);

    public Task<long> IncrementAsync(string key, long delta, TimeSpan ttl) => inner.IncrementAsync(key, delta, ttl);

    public Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl) => inner.HashIncrementAsync(key, field, delta, ttl);

    public Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key) => inner.HashGetAllAsync(key);

    public Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key) => inner.HashDrainAsync(key);

    public Task<bool> SetAddAsync(string key, string member, TimeSpan ttl) => inner.SetAddAsync(key, member, ttl);

    public Task<bool> SetRemoveAsync(string key, string member) => inner.SetRemoveAsync(key, member);

    public Task<IReadOnlyList<string>> SetMembersAsync(string key) => inner.SetMembersAsync(key);

    public Task<long> SetCountAsync(string key) => inner.SetCountAsync(key);
}
