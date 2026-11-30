using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Presenting;

// A store that, once, runs a step right after a read of an armed key returned (so the reader holds a version that is stale by
// the time it writes): what another pod's write during a lapsed lease looks like. The step gets the store underneath.
public sealed class AfterReadLiveStore(ILiveStore inner) : DelegatingLiveStore(inner)
{
    private (string Key, Func<ILiveStore, Task> Step)? _armed;

    public ILiveStore Underneath => Inner;

    public void Arm(string key, Func<ILiveStore, Task> step) => _armed = (key, step);

    public override async Task<LiveValue<T>?> GetAsync<T>(string key)
    {
        var read = await base.GetAsync<T>(key);
        if (_armed is { } armed && armed.Key == key)
        {
            _armed = null;
            await armed.Step(Inner);
        }
        return read;
    }
}
