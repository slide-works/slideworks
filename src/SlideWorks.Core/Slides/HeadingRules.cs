using System.Text.Json;
using SlideWorks.Core.Slides.Layouts;

namespace SlideWorks.Core.Slides;

// The kicker and headline every content layout opens with, checked once for all of them from
// LayoutDefinition.Validate (keyed on the field names "headline" and "kicker"), not in each layout.
//
// Headline: SlideHeading shrinks it on the client from 64 px to HEADLINE_FLOOR to keep it to its line
// budget (2 lines; image with position "right" keeps 3 in its 760 px column). useFitText returns the
// floor even when nothing fits, so the server refuses a headline whose SlideFit.Lines at the floor,
// at the headline's width, exceeds the budget. At 48 px the 1560 px headline holds 58 average
// characters a line (1560 / (48 × 0.56)), so 100 characters of lowercase prose take 2 lines while
// 100 capital letters (1.39 average characters each) take 3 and are refused.
// Quote has its own headline fit (QuoteLayout) and close its own shrink (CloseLayout); image with
// position "right" is checked at full size by ImageLayout, which is stricter than the floor.
//
// Quiz: its heading is `title`, and the start screen has room for three lines of it at the floor. The title a slide
// already has is not checked again (SlotValidation.KeptTitle), so a quiz saved before this rule can still be edited.
//
// Kicker: one row, uppercase, with letter-spacing. The client (Kicker) sets it at 32 px and shrinks it to
// KICKER_SIZE to keep one row, so the row is checked at KICKER_SIZE. Every letter is counted as a capital, as the client
// uppercases it, and the spacing folds into the em (em + spacing, in em units) because SlideFit.Lines
// has no letter-spacing parameter.
//
// Timer (SW-614 C5): the ring stands at the right of the heading, so the headline and kicker keep to BESIDE_TIMER_WIDTH,
// except on the timer layout, whose clock is below them. The body rules don't change: the heading beside a timer takes
// the 180 px that a kicker and two headline lines take, which SlideFit.BODY_HEIGHT already assumes.
//
// Wheel (SW-623 C1): the headline stands beside the wheel, so it keeps to BESIDE_WHEEL_WIDTH.
internal static class HeadingRules
{
    public const double HEADLINE_START = 64;
    public const double HEADLINE_FLOOR = 48;
    public const double HEADLINE_WIDTH = 1560;
    public const int HEADLINE_LINES = 2;
    public const int QUIZ_TITLE_LINES = 3;

    private const double KICKER_SIZE = 20;
    private const double KICKER_SPACING = 0.18;
    private const double KICKER_WIDTH = 1680;
    private const double BESIDE_TIMER_WIDTH = 1240;
    private const double BESIDE_WHEEL_WIDTH = 720;

    public static void Check(string layout, JsonElement slots, string path, SlotValidation validation)
    {
        var besideTimer = validation.Timer is not null && layout != "timer";
        if (Text(slots, "kicker") is { } kicker)
        {
            var (size, spacing, width) = Kicker(layout, slots);
            CheckKicker(kicker, path, besideTimer ? Math.Min(width, BESIDE_TIMER_WIDTH) : width, size, spacing, validation, besideTimer);
        }

        if (Text(slots, "headline") is { } headline && layout is not ("quote" or "close") && !IsImageRight(layout, slots))
        {
            var (width, beside) = HeadlineRoom(layout, besideTimer);
            CheckHeadline(headline, "headline", HEADLINE_LINES, path, validation, width, beside);
        }

        if (layout == "quiz" && Text(slots, "title") is { } title && title != validation.KeptTitle)
        {
            CheckHeadline(title, "title", QUIZ_TITLE_LINES, path, validation, HEADLINE_WIDTH, "");
        }
    }

    // The drawn size, letter-spacing (em) and width of a layout's kicker.
    public static (double Size, double Spacing, double Width) Kicker(string layout, JsonElement slots) => layout switch
    {
        // Join's text column: 1680 less the 780 px QR code and the 72 px gap, at 36 px with 0.14em.
        "join" => (36, 0.14, 828),
        // The title slide pads its content 40 px on the left.
        "title" => (KICKER_SIZE, KICKER_SPACING, KICKER_WIDTH - 40),
        "image" when IsImageRight(layout, slots) => (KICKER_SIZE, KICKER_SPACING, 760),
        _ => (KICKER_SIZE, KICKER_SPACING, KICKER_WIDTH),
    };

    // field is the slot the heading is in, and budget the most lines it may take at the floor.
    private static void CheckHeadline(string text, string field, int budget, string path, SlotValidation validation, double width, string beside)
    {
        var lines = SlideFit.Lines(text, width, HEADLINE_FLOOR, validation.Widths.Head);
        if (lines > budget)
        {
            validation.Fail($"{path}.{field}", $"{field}: too much text to fit in {budget} lines{beside} (it wraps to about {lines} even at the smallest size); shorten it");
        }
    }

    // How wide the headline may be, and what it stands beside when that takes room from it.
    private static (double Width, string Beside) HeadlineRoom(string layout, bool besideTimer)
    {
        if (layout == WheelLayout.NAME)
        {
            return (BESIDE_WHEEL_WIDTH, " beside the wheel");
        }

        return besideTimer ? (BESIDE_TIMER_WIDTH, " beside the timer") : (HEADLINE_WIDTH, "");
    }

    private static void CheckKicker(string text, string path, double width, double size, double spacing, SlotValidation validation, bool besideTimer)
    {
        var lines = SlideFit.Lines(text.ToUpperInvariant(), width, size, validation.Widths.Body + spacing);
        if (lines > 1)
        {
            var why = besideTimer ? " beside the timer" : " (it is drawn in capitals with wide letter-spacing)";
            validation.Fail($"{path}.kicker", $"kicker: too much text to fit on one line{why}; shorten it");
        }
    }

    public static bool IsImageRight(string layout, JsonElement slots) =>
        layout == "image" && Text(slots, "position") == "right";

    private static string? Text(JsonElement slots, string name) =>
        slots.ValueKind == JsonValueKind.Object && slots.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
}
