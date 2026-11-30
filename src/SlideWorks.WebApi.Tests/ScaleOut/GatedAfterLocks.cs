using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's locks that hold the armed lock's holder just after it has the lease, until the test lets it go, so a second pod can be
// seen queueing behind a holder that has not yet done its work. The gate key is "lock-after:<name>".
public sealed class GatedAfterLocks(ILiveLocks inner, Gate gate) : ILiveLocks
{
    public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        var held = await inner.AcquireAsync(name, ct);
        try
        {
            await gate.PassAsync($"lock-after:{name}");
        }
        catch
        {
            await held.DisposeAsync();
            throw;
        }
        return held;
    }
}
