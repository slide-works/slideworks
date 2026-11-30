using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Pod signals as they are with Redis unreachable: a publish fails with LiveUnavailableException (RedisCalls' answer), while
// this pod's own subscriptions still work.
public sealed class FailingPodSignals(IPodSignals inner) : IPodSignals
{
    public Task PublishAsync<T>(T signal) where T : class => throw new LiveUnavailableException("Redis did not answer.", null);

    public IDisposable Subscribe<T>(Func<T, Task> handler) where T : class => inner.Subscribe(handler);
}
