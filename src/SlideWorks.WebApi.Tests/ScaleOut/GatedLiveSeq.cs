using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's sequence that holds the armed scope's caller just after it has its number, until the test lets it go. The gate key is
// "seq-after:<scope>". A publisher held there has stamped its views and not yet sent them.
public sealed class GatedLiveSeq(ILiveSeq inner, Gate gate) : ILiveSeq
{
    public async Task<long> NextAsync(string scope)
    {
        var next = await inner.NextAsync(scope);
        await gate.PassAsync($"seq-after:{scope}");
        return next;
    }
}
