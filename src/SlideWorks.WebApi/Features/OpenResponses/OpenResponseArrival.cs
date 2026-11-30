using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Opens a word-cloud or open-text slide's round when the presenter arrives on it and closes it when they leave (D5), through
// OpenResponseControls.ArriveAsync. A singleton because it is an observer, so the per-request controls are resolved through
// a scope per call. One change per deck is handled at a time across pods (lock open-arrival:<deck id>), so two moves onto one
// slide, on this pod or another, can't both open its first round. Pods tell it of changes in no fixed order, so once it has the
// lock it drops a change that is not the presentation's current one: from an older epoch (a delayed event resuming after the
// presentation was stopped and started again), or a lower seq in this epoch, or for a presentation that has ended: the newer change's own call is the
// one that arrives, and an older one handled last would leave the round of a slide the presenter has left. A failure goes
// back to the registry, which logs it and carries on.
[RegisterSingleton(For = typeof(IPresentationObserver), OfCollection = true)]
public sealed class OpenResponseArrival(IServiceScopeFactory scopes, ILiveLocks locks) : IPresentationObserver
{
    public async Task OnChangedAsync(PresentationState state)
    {
        await using (await locks.AcquireAsync(LiveKeys.OpenArrivalLock(state.DeckId)))
        {
            await using var scope = scopes.CreateAsyncScope();
            if (await scope.ServiceProvider.GetRequiredService<IPresentations>().GetAsync(state.DeckId) is not { } now
                || now.Epoch != state.Epoch || now.Seq > state.Seq)
            {
                return;
            }
            await scope.ServiceProvider.GetRequiredService<OpenResponseControls>().ArriveAsync(state.DeckId, state.Slide, CancellationToken.None);
        }
    }
}
