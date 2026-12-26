using System.Text.Json;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class GuessLayout
{
    private const int MOST = 1_000_000_000;

    public static LayoutDefinition Definition { get; } = new("guess", "Guess the number slide: each person types one whole number from lowest to highest on their phone while the deck is live. Use it for an estimate the room can be surprised by; use poll to pick between a few answers. The real number, if there is one, goes in poll.answer and never in the slots: everyone who can open the deck can read the slots. Settings (when results show, when it opens, a time limit in seconds) also go on add_slide's poll object, or later with update_poll.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Req("lowest", new NumberSlot(0, MOST, true), "The lowest number a person can guess"),
        Req("highest", new NumberSlot(0, MOST, true), "The highest number a person can guess; above lowest"),
    ], rules: Rule);

    private static void Rule(JsonElement slots, string path, SlotValidation validation)
    {
        // A whole number may be written 5.0, which GetInt32 refuses.
        if (slots.GetProperty("highest").GetDouble() <= slots.GetProperty("lowest").GetDouble())
        {
            validation.Fail($"{path}.highest", "must be above lowest");
        }
    }
}
