using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Slides;

namespace SlideWorks.WebApi.Realtime.Presenting;

// One live slide as the countdown sees it (SW-614 C4): its id, and its timer or null. On the timer layout the timer's
// label is the slide's headline.
internal sealed record DeckTimer(Guid SlideId, SlideTimer? Timer)
{
    // slotsJson is needed only for a slide that has a timer.
    public static DeckTimer Read(string deckId, Guid slideId, string layout, string? timerJson, string? slotsJson)
    {
        if (timerJson is null)
        {
            return new DeckTimer(slideId, null);
        }
        var slide = new Slide { Id = slideId, DeckId = deckId, Layout = layout, TimerJson = timerJson, SlotsJson = slotsJson! };
        return new DeckTimer(slideId, SlideJson.Timer(slide) is { } timer
            ? timer with { Label = SlideTimerView.Of(slide, SlideJson.Slots(slide))!.Label }
            : null);
    }
}
