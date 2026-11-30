using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// A pod's locks that report an entry into the armed deck's presentation lock to the OverlapGate before waiting for it.
public sealed class OverlapLiveLocks(ILiveLocks inner, OverlapGate gate, Func<string> pod) : ILiveLocks
{
    public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        if (name.StartsWith("present:", StringComparison.Ordinal) && gate.Watches(name["present:".Length..]))
        {
            gate.Arrive(pod());
        }
        return inner.AcquireAsync(name, ct);
    }
}
