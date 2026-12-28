using System.Text.Json;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class TimerLayout
{
    private const int HEADLINE_MAX = 24;
    private const int LINE_MAX = 90;

    // The line under the clock is set at 38 px and keeps to one line.
    private const int LINE_SIZE = 38;
    private const int LINE_WIDTH = 1680;

    public static LayoutDefinition Definition { get; } = new("timer", "A slide that is only a clock (dark), for group work and breaks: a headline, large digits, a bar that empties and one line. Set its length with `timer`, such as {\"minutes\": 5}. The headline is the label people see on their phones, and `done` replaces `instruction` at zero.", LayoutSurface.Dark,
    [
        Req("headline", new TextSlot(HEADLINE_MAX), "Set at 60 px; the label people see on their phones"),
        Opt("instruction", new TextSlot(LINE_MAX), "One line under the clock: about 75 characters of prose fit"),
        Opt("done", new TextSlot(LINE_MAX), "One line that replaces the instruction at zero; left out, the instruction stays"),
    ], rules: Rule);

    private static void Rule(JsonElement slots, string path, SlotValidation validation)
    {
        CheckOneLine(slots, "instruction", path, validation);
        CheckOneLine(slots, "done", path, validation);
    }

    private static void CheckOneLine(JsonElement slots, string name, string path, SlotValidation validation)
    {
        if (slots.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String)
        {
            var lines = SlideFit.Lines(value.GetString()!, LINE_WIDTH, LINE_SIZE, validation.Widths.Body);
            if (lines > 1)
            {
                validation.Fail($"{path}.{name}", $"too much text to fit on one line (it wraps to about {lines}); shorten it");
            }
        }
    }
}
