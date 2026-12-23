using System.Text.Json;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class CodeLayout
{
    // Each is a Shiki language id, except text, which has no colouring.
    public static readonly IReadOnlyList<string> Languages =
    [
        "csharp", "typescript", "javascript", "tsx", "json", "yaml", "sql", "bash", "python", "go", "java", "kotlin",
        "scala", "swift", "rust", "html", "css", "text",
    ];

    // 12 lines of up to 110 columns and the 11 line breaks between them, with room for wide characters.
    private const int CODE_LENGTH = 1500;
    private const int FILE_LENGTH = 60;
    private const int MAX_FOCUS = 5;

    public static LayoutDefinition Definition { get; } = new("code", "A code window with 1–12 lines (9 with a callout, 110 characters across, 50 each side with before and after), light or dark. Add after for before and after side by side. Lines can light up, one per step, while the rest dim.", LayoutSurface.Either,
    [
        Opt("kicker", new TextSlot(KICKER)),
        Req("headline", new TextSlot(HEADLINE)),
        Emphasis("headline"),
        Req("code", Panel()),
        Opt("after", Panel(), "Makes it before and after: code is the before, after is drawn beside it. Not allowed with focus"),
        Opt("focus", new ListSlot(Obj(
            Req("from", new NumberSlot(1, CodeFit.MAX_LINES, true), "The first line to light up, 1 is the first line of code"),
            Req("to", new NumberSlot(1, CodeFit.MAX_LINES, true), "The last line to light up, at least from")), 1, MAX_FOCUS), "Lines of code to light up while the others dim. With reveal one-by-one each is a step"),
        Opt("reveal", Reveal(), REVEAL),
        Opt("callout", new BlockSlot(InlineBlocks.Callout)),
    ], steps: StepPlan.List("focus"), rules: Rule);

    private static ObjectSlot Panel() => Obj(
        Req("text", new CodeSlot(CODE_LENGTH, CodeFit.MAX_LINES)),
        Req("language", new EnumSlot([.. Languages])),
        Opt("file", new CodeSlot(FILE_LENGTH, 1)),
        Opt("label", new TextSlot(24)),
        Opt("added", new ListSlot(new NumberSlot(1, CodeFit.MAX_LINES, true), 1, CodeFit.MAX_LINES), "Line numbers drawn as added, 1 is the first line"),
        Opt("removed", new ListSlot(new NumberSlot(1, CodeFit.MAX_LINES, true), 1, CodeFit.MAX_LINES), "Line numbers drawn as removed, 1 is the first line"));

    private static void Rule(JsonElement slots, string path, SlotValidation validation)
    {
        EmphasisRules.Check(slots, path, validation, "headline");
        var panels = new List<(string Name, JsonElement Panel)> { ("code", slots.GetProperty("code")) };
        var hasAfter = ObjectSlot.IsPresent(slots, "after", out var after);
        if (hasAfter)
        {
            panels.Add(("after", after));
        }

        var lines = slots.GetProperty("code").GetProperty("text").GetString()!.Split('\n').Length;
        foreach (var (name, panel) in panels)
        {
            LinesRule(panel, $"{path}.{name}", validation);
        }

        FocusRule(slots, path, lines, hasAfter, validation);
        FitRule(slots, path, panels, validation);
    }

    // added and removed name lines that exist.
    private static void LinesRule(JsonElement panel, string path, SlotValidation validation)
    {
        var count = panel.GetProperty("text").GetString()!.Split('\n').Length;
        foreach (var name in new[] { "added", "removed" })
        {
            if (!ObjectSlot.IsPresent(panel, name, out var list))
            {
                continue;
            }

            var index = 0;
            foreach (var number in list.EnumerateArray())
            {
                if (number.GetInt32() > count)
                {
                    validation.Fail($"{path}.{name}[{index}]", $"at most {count} (the number of lines)");
                }

                index++;
            }
        }
    }

    private static void FocusRule(JsonElement slots, string path, int lines, bool hasAfter, SlotValidation validation)
    {
        if (!ObjectSlot.IsPresent(slots, "focus", out var focus))
        {
            return;
        }

        if (hasAfter)
        {
            validation.Fail($"{path}.focus", "not allowed with after");
            return;
        }

        var index = 0;
        foreach (var range in focus.EnumerateArray())
        {
            var from = range.GetProperty("from").GetInt32();
            var to = range.GetProperty("to").GetInt32();
            if (from > lines)
            {
                validation.Fail($"{path}.focus[{index}].from", $"at most {lines} (the number of lines)");
            }

            if (to < from)
            {
                validation.Fail($"{path}.focus[{index}].to", $"at least {from}");
            }
            else if (to > lines)
            {
                validation.Fail($"{path}.focus[{index}].to", $"at most {lines} (the number of lines)");
            }

            index++;
        }
    }

    // The code is refused when the type size would fall under 24: a panel that cannot be read at its own size is
    // named, so before and after say which side to cut.
    private static void FitRule(JsonElement slots, string path, List<(string Name, JsonElement Panel)> panels, SlotValidation validation)
    {
        var height = ObjectSlot.IsPresent(slots, "callout", out _) ? CodeFit.SLIDE_HEIGHT_WITH_CALLOUT : CodeFit.SLIDE_HEIGHT;
        foreach (var (name, panel) in panels)
        {
            var extent = CodeFit.Extent(panel.GetProperty("text").GetString()!);
            if (CodeFit.SizeOf(extent, CodeFit.SLIDE_WIDTH, height, panels.Count > 1) < CodeFit.MIN_SIZE)
            {
                validation.Fail($"{path}.{name}.text", CodeFit.Refusal(extent.Lines, extent.Columns));
            }
        }
    }
}
