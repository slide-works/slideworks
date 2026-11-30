using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Which pods count as alive, decided by the test. One instance is shared by both hosts, and each host's ILivePods is wrapped with
// it: a pod the test declared dead is not listed alive, whatever its heartbeat does, so a test never waits for a real TTL.
public sealed class PodLiveness
{
    private readonly Lock _lock = new();
    private readonly HashSet<string> _dead = new(StringComparer.Ordinal);

    public void Declare(string podId, bool alive)
    {
        lock (_lock)
        {
            _ = alive ? _dead.Remove(podId) : _dead.Add(podId);
        }
    }

    public bool IsDead(string podId)
    {
        lock (_lock)
        {
            return _dead.Contains(podId);
        }
    }

    // Wraps each host's ILivePods; the real one underneath keeps running (and keeps the host's registration).
    public void Register(IServiceCollection services) => services.Decorate<ILivePods>((_, inner) => new ControlledPods(inner, this));

    private sealed class ControlledPods(ILivePods inner, PodLiveness liveness) : ILivePods
    {
        public string Id => inner.Id;

        public async Task<IReadOnlySet<string>> AliveAsync(IReadOnlyCollection<string> podIds)
            => (await inner.AliveAsync(podIds)).Where(id => !liveness.IsDead(id)).ToHashSet(StringComparer.Ordinal);
    }
}
