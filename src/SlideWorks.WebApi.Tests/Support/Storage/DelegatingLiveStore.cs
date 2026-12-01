using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// An ILiveStore that passes every call to the store under it. A test decorator derives from it and overrides the one call it
// holds, hooks or fails.
public abstract class DelegatingLiveStore(ILiveStore inner) : ILiveStore
{
    protected ILiveStore Inner { get; } = inner;

    public virtual Task<LiveValue<T>?> GetAsync<T>(string key) => Inner.GetAsync<T>(key);

    public virtual Task<long> SetAsync<T>(string key, T value, TimeSpan ttl) => Inner.SetAsync(key, value, ttl);

    public virtual Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl) => Inner.SetIfAbsentAsync(key, value, ttl);

    public virtual Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        => Inner.CompareAndSetAsync(key, expectedVersion, value, ttl);

    public virtual Task<bool> DeleteAsync(string key) => Inner.DeleteAsync(key);

    public virtual Task<long> IncrementAsync(string key, long delta, TimeSpan ttl) => Inner.IncrementAsync(key, delta, ttl);

    public virtual Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl) => Inner.HashIncrementAsync(key, field, delta, ttl);

    public virtual Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key) => Inner.HashGetAllAsync(key);

    public virtual Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key) => Inner.HashDrainAsync(key);

    public virtual Task<bool> SetAddAsync(string key, string member, TimeSpan ttl) => Inner.SetAddAsync(key, member, ttl);

    public virtual Task<bool> SetRemoveAsync(string key, string member) => Inner.SetRemoveAsync(key, member);

    public virtual Task<IReadOnlyList<string>> SetMembersAsync(string key) => Inner.SetMembersAsync(key);

    public virtual Task<long> SetCountAsync(string key) => Inner.SetCountAsync(key);
}
