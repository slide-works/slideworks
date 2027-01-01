using System.Text.Json;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Decks.Views;

// A wheel slide's wheel on the play and presenter slides (SW-623 C1). Clients compare the key and never build anything
// from it.
public sealed record SlideWheelView(string Key)
{
    // Null for every other layout, and for slots that don't read as a wheel's (a template's own `wheel` layout may have
    // any), so no client takes such a slide for a wheel. The slots are the deck's own, never a translation's.
    public static SlideWheelView? Of(Slide slide, JsonElement slots) =>
        DeckWheel.Read(slide.Id, slide.Layout, slots.GetRawText()) is null ? null : new SlideWheelView(DeckWheel.KeyOf(slide.Id, slots));
}
