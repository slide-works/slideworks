using System.Text.Json;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Decks.Views;

// A wheel slide's wheel on the play and presenter slides (SW-623 C1). Clients compare the key and never build anything
// from it.
public sealed record SlideWheelView(string Key)
{
    private const string WHEEL_LAYOUT = "wheel";

    // Null for every other layout. The slots are the deck's own, never a translation's.
    public static SlideWheelView? Of(Slide slide, JsonElement slots) =>
        slide.Layout == WHEEL_LAYOUT ? new SlideWheelView(DeckWheel.KeyOf(slide.Id, slots)) : null;
}
