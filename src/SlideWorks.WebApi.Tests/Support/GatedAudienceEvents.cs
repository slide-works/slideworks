using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support;

// The audience bus with a gate in front of its subscribers (in the app the one subscriber is the relay that sends over the
// hub): armed, the next event to reach a subscriber stops there until the test releases it, so a test decides when this pod's
// hub send happens. Unarmed it only forwards. Register with Decorate; resolve the singleton to arm it.
public sealed class GatedAudienceEvents(IAudienceEvents inner) : IAudienceEvents
{
    private readonly Lock _lock = new();
    private (TaskCompletionSource Entered, TaskCompletionSource Release)? _gate;
    private TaskCompletionSource? _release;

    // Returns when an event has reached a subscriber; the event waits there until Release.
    public Task ArmAsync()
    {
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_lock)
        {
            _release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _gate = (entered, _release);
        }
        return entered.Task;
    }

    public void Release()
    {
        lock (_lock)
        {
            _release?.TrySetResult();
        }
    }

    public Task PublishAsync(AudienceEvent audienceEvent) => inner.PublishAsync(audienceEvent);

    public Task PublishDeliveredAsync(AudienceEvent audienceEvent) => inner.PublishDeliveredAsync(audienceEvent);

    public IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler) => inner.Subscribe(deckId, async audienceEvent =>
    {
        (TaskCompletionSource Entered, TaskCompletionSource Release)? gate;
        lock (_lock)
        {
            gate = _gate;
            _gate = null;
        }
        if (gate is { } held)
        {
            held.Entered.TrySetResult();
            await held.Release.Task;
        }
        await handler(audienceEvent);
    });

    public static void Decorate(IServiceCollection services)
    {
        var original = services.Last(d => d.ServiceType == typeof(IAudienceEvents));
        services.Remove(original);
        services.AddSingleton(provider => new GatedAudienceEvents(
            original.ImplementationFactory?.Invoke(provider) as IAudienceEvents
            ?? (IAudienceEvents)ActivatorUtilities.CreateInstance(provider, original.ImplementationType!)));
        services.AddSingleton<IAudienceEvents>(provider => provider.GetRequiredService<GatedAudienceEvents>());
    }
}
