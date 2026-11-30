using System.Collections.Concurrent;

namespace SlideWorks.WebApi.Realtime.LiveState;

// The handlers subscribed on this pod, by signal type. Both IPodSignals implementations deliver through it.
public sealed class PodSignalHandlers(ILogger<PodSignalHandlers> logger)
{
    private readonly ConcurrentDictionary<Type, List<Delegate>> _handlers = new();

    public IDisposable Add<T>(Func<T, Task> handler) where T : class
    {
        var list = _handlers.GetOrAdd(typeof(T), _ => []);
        lock (list)
        {
            list.Add(handler);
        }
        return new Subscription(() =>
        {
            lock (list)
            {
                list.Remove(handler);
            }
        });
    }

    // The registered types by their full name, so a signal that arrives as JSON finds the type to read it as.
    public Type? TypeNamed(string name) => _handlers.Keys.FirstOrDefault(t => t.FullName == name);

    public async Task DeliverAsync(Type type, object signal)
    {
        if (!_handlers.TryGetValue(type, out var list))
        {
            return;
        }
        Delegate[] snapshot;
        lock (list)
        {
            snapshot = [.. list];
        }
        foreach (var handler in snapshot)
        {
            try
            {
                await (Task)handler.DynamicInvoke(signal)!;
            }
            catch (Exception e)
            {
                // One handler's failure must not stop the others from seeing the signal.
                logger.LogError(e, "A handler of signal {Signal} failed.", type.Name);
            }
        }
    }

    private sealed class Subscription(Action remove) : IDisposable
    {
        public void Dispose() => remove();
    }
}
