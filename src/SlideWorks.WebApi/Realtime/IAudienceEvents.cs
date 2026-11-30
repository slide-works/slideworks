namespace SlideWorks.WebApi.Realtime;

// The in-process bus for audience events, like IDeckEvents (J4): a feature publishes and moves on, and the hub's relay
// forwards to audience:{deckId} (guests) or audience-watch:{deckId} (the owner). Features never call IHubContext.
public interface IAudienceEvents
{
    Task PublishAsync(AudienceEvent audienceEvent);

    // Publishes and completes once this process's subscribers have handled the event (the relay's hub send included), so a
    // caller holding a cross-pod lock can keep the lock until the event has gone out and the next holder's events follow it
    // on the wire. A bus with no queue between publisher and handler is already delivered.
    Task PublishDeliveredAsync(AudienceEvent audienceEvent) => PublishAsync(audienceEvent);

    IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler);
}
