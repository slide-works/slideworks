using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.QuickPolls;

// Hands every accepted change to a presentation to QuickPollArrivals, which reads the position itself.
[RegisterSingleton(For = typeof(IPresentationObserver), OfCollection = true)]
public sealed class QuickPollArrivalObserver(QuickPollArrivals arrivals) : IPresentationObserver
{
    public Task OnChangedAsync(PresentationState state) => arrivals.ArriveAsync(state.DeckId);
}
