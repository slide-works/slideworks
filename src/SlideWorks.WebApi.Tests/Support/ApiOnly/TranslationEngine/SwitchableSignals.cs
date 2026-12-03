using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// The host's pod signals, with switches a test flips (SW-1261 C8). FailPublish: a publish throws LiveUnavailableException, as
// with Redis unreachable. Lose<T>: this pod ignores a delivered T, as a pod that missed the signal. Its other subscriptions keep working. Decorate IPodSignals with it in ConfigureTestServices; a test that flips a switch undoes it in its teardown.
public sealed class SwitchableSignals(IPodSignals inner) : IPodSignals
{
    private volatile bool _failPublish;
    private volatile Type? _lost;
    private readonly Lock _lock = new();
    private readonly Dictionary<Type, TaskCompletionSource> _expected = [];

    public bool FailPublish
    {
        get => _failPublish;
        set => _failPublish = value;
    }

    public void Lose<T>() => _lost = typeof(T);

    // Completes once this pod's handler of the next T has finished (not when T was ignored by Lose), so a test that needs the
    // reload another pod's signal causes waits for it, bounded, instead of polling.
    public Task Expect<T>()
    {
        var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_lock)
        {
            _expected[typeof(T)] = done;
        }
        return done.Task;
    }

    public void Reset()
    {
        _failPublish = false;
        _lost = null;
    }

    public Task PublishAsync<T>(T signal) where T : class
    {
        if (_failPublish)
        {
            throw new LiveUnavailableException("Redis did not answer.", null);
        }
        return inner.PublishAsync(signal);
    }

    public IDisposable Subscribe<T>(Func<T, Task> handler) where T : class
        => inner.Subscribe<T>(async signal =>
        {
            if (_lost == typeof(T))
            {
                return;
            }
            await handler(signal);
            lock (_lock)
            {
                if (_expected.Remove(typeof(T), out var done))
                {
                    done.TrySetResult();
                }
            }
        });
}
