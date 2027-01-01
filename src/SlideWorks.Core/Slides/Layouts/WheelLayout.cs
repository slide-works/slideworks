using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class WheelLayout
{
    public const string NAME = "wheel";

    private const int HEADLINE_MAX = 50;
    private const int ENTRY_MAX = 40;
    private const int ENTRIES_MIN = 2;
    private const int ENTRIES_MAX = 50;

    // Whether a name is no longer than an entry can be, counted as the entries slot counts it.
    public static bool FitsEntry(string name)
        => name.Length <= ENTRY_MAX * TextSlot.UTF16_UNITS_PER_CHARACTER && TextSlot.Length(name) <= ENTRY_MAX;

    public static LayoutDefinition Definition { get; } = new(NAME, "A wheel that picks one name or topic at random in front of the room (dark): a headline beside the wheel and 2 to 50 entries. The first Next spins it and the second moves on.", LayoutSurface.Dark,
    [
        Req("headline", new TextSlot(HEADLINE_MAX), "Two lines at most, beside the wheel"),
        Req("entries", new ListSlot(new TextSlot(ENTRY_MAX), ENTRIES_MIN, ENTRIES_MAX), "The names or topics on the wheel; the same one may be there twice"),
        Opt("after", new EnumSlot("remove", "keep") { Default = "remove" }, "What happens to an entry after it is picked: 'remove' (the default) takes it off at the next spin, 'keep' leaves it on"),
    ], steps: StepPlan.Always(_ => 1, "1 for the spin"));
}
