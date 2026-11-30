namespace SlideWorks.WebApi.Realtime.LiveState;

// IPodSignals for one process: every handler is on this pod, so a publish is a local delivery.
public sealed class InMemoryPodSignals(PodSignalHandlers handlers) : IPodSignals
{
    public Task PublishAsync<T>(T signal) where T : class => handlers.DeliverAsync(typeof(T), signal);

    public IDisposable Subscribe<T>(Func<T, Task> handler) where T : class => handlers.Add(handler);
}
