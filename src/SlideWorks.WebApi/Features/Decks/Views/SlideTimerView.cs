using System.Text.Json;
using System.Text.Json.Serialization;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Features.Slides;

namespace SlideWorks.WebApi.Features.Decks.Views;

// A slide's timer on the play, presenter and deck page slides (SW-614 C2). Key is the slide's id as 32 hex characters:
// clients compare it and never build anything from it.
public sealed record SlideTimerView(
    string Key,
    int LimitMs,
    int WarnMs,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label,
    bool Chime,
    SlideTimerStart Start)
{
    // The layout whose headline is its timer's label. It is read by name from the slots given.
    private const string TIMER_LAYOUT = "timer";

    private const int MS = 1000;

    // Null when the slide has no timer. The slots are the deck's own, never a translation's (D14).
    public static SlideTimerView? Of(Slide slide, JsonElement slots) =>
        SlideJson.Timer(slide) is { } timer ? From(slide, timer, slots) : null;

    private static SlideTimerView From(Slide slide, SlideTimer timer, JsonElement slots) => new(
        slide.Id.ToString("N"),
        timer.Seconds * MS,
        timer.WarnSeconds * MS,
        slide.Layout == TIMER_LAYOUT ? Headline(slots) : timer.Label,
        timer.Chime,
        timer.Start);

    private static string? Headline(JsonElement slots) =>
        slots.ValueKind == JsonValueKind.Object
        && slots.TryGetProperty("headline", out var headline)
        && headline.ValueKind == JsonValueKind.String
            ? headline.GetString()
            : null;
}
