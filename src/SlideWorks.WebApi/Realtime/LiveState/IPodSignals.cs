namespace SlideWorks.WebApi.Realtime.LiveState;

// In-process signals that must reach every pod (C5): device session ended, captions room changed, corrections forgotten,
// reactions flushed. Handlers on every pod run once per signal, including the publishing pod, which delivers locally and
// ignores its own echo. Cross-pod delivery is at most once (pub/sub): a pod that was down or cut off misses the signal.
public interface IPodSignals
{
    Task PublishAsync<T>(T signal) where T : class;

    // Handlers of the exact type T. Dispose to stop.
    IDisposable Subscribe<T>(Func<T, Task> handler) where T : class;
}
