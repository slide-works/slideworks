using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's store that holds a read of the armed deck's presentation until both pods have arrived (see OverlapGate).
public sealed class OverlapLiveStore(ILiveStore inner, OverlapGate gate, Func<string> pod) : DelegatingLiveStore(inner)
{
    public override async Task<LiveValue<T>?> GetAsync<T>(string key)
    {
        if (key.StartsWith("present:", StringComparison.Ordinal) && gate.Watches(key["present:".Length..]))
        {
            gate.Arrive(pod());
            await gate.BothArrivedAsync();
        }
        return await base.GetAsync<T>(key);
    }
}
