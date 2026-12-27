using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Quiz;

// Hands every accepted change to a presentation to QuizArrivals, which reads the position itself: the state is only a signal
// for the deck.
[RegisterSingleton(For = typeof(IPresentationObserver), OfCollection = true)]
public sealed class QuizArrivalObserver(QuizArrivals arrivals) : IPresentationObserver
{
    public Task OnChangedAsync(PresentationState state) => arrivals.ArriveAsync(state.DeckId);
}
