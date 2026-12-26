using System.Globalization;
using System.Text.Json;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class ScalesLayout
{
    private const int DEFAULT_MIN = 1;
    private const int DEFAULT_MAX = 5;
    private const int FEWEST_STEPS = 3;
    private const int MOST_STEPS = 10;

    public static LayoutDefinition Definition { get; } = new("scales", "Scales slide: the room rates each of 1 to 8 statements on one scale, on their phones, while the deck is live. Use it to see how strongly people agree with several statements, or how they score several things; use poll to pick between options and ranking to put them in order. The scale runs from min to max, 3 to 10 steps. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Req("statements", new ListSlot(new TextSlot(80), 1, 8), "Each statement needs its own text: two that match, ignoring case and spaces at the ends, are refused"),
        Opt("min", new NumberSlot(0, 1, true), "The lowest score; default 1"),
        Opt("max", new NumberSlot(2, 10, true), "The highest score; default 5. max - min + 1 is the number of steps, 3 to 10"),
        Opt("minLabel", new TextSlot(24), "What the lowest score means, such as 'Disagree'"),
        Opt("maxLabel", new TextSlot(24), "What the highest score means, such as 'Agree'"),
    ], rules: Rule);

    private static void Rule(JsonElement slots, string path, SlotValidation validation)
    {
        var steps = Number(slots, "max", DEFAULT_MAX) - Number(slots, "min", DEFAULT_MIN) + 1;
        if (steps < FEWEST_STEPS || steps > MOST_STEPS)
        {
            validation.Fail($"{path}.max", string.Create(CultureInfo.InvariantCulture,
                $"gives {steps} steps from min; use {FEWEST_STEPS} to {MOST_STEPS}"));
        }

        ItemsHaveOwnText.Check(slots, "statements", "statement", path, validation);
    }

    // A whole number may be written 5.0, which GetInt32 refuses.
    private static int Number(JsonElement slots, string name, int missing) =>
        ObjectSlot.IsPresent(slots, name, out var value) ? (int)value.GetDouble() : missing;
}
