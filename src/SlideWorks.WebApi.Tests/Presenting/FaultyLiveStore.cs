using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Presenting;

// A store whose writes to the presenting state can be refused (what a lapsed lease looks like), or fail like an unreachable
// Redis, and whose present:decks refresh can fail after the state write went through. Armed per test; off by default.
public sealed class FaultyLiveStore(ILiveStore inner) : DelegatingLiveStore(inner)
{
    private volatile bool _refuseWrites;
    private volatile bool _failWrites;
    private volatile bool _failDeckSet;

    public void RefuseStateWrites(bool on = true) => _refuseWrites = on;

    public void FailStateWrites(bool on = true) => _failWrites = on;

    public void FailDeckSetRefresh(bool on = true) => _failDeckSet = on;

    public override Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
    {
        if (_failWrites && IsState(key))
        {
            throw new LiveUnavailableException("The store is unreachable (test).", null);
        }
        return _refuseWrites && IsState(key) ? Task.FromResult(false) : base.CompareAndSetAsync(key, expectedVersion, value, ttl);
    }

    public override Task<bool> SetAddAsync(string key, string member, TimeSpan ttl)
        => _failDeckSet && key == LiveKeys.PRESENT_DECKS ? throw new LiveUnavailableException("The store is unreachable (test).", null) : base.SetAddAsync(key, member, ttl);

    private static bool IsState(string key) => key.StartsWith("present:", StringComparison.Ordinal) && key != LiveKeys.PRESENT_DECKS;
}
