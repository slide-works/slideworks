namespace SlideWorks.WebApi.Features.Templates.Layouts;

// How LayoutSamples.Maximum (SlotContent and SampleText in Core) fills a layout, in words for whoever has to size one.
public static class LayoutMaximum
{
    public const string TEXT =
        "To be approved, the layout must stay inside x 120 to 1800 and y 150 to 996 on the 1920x1080 slide with everything full at once: "
        + "every list at its max items, every text at its max length in made-up words of 4 to 9 letters with wide letters (m, w) in every third word, "
        + "every number at its max, every enum at its longest value, every block at its own limits and every optional slot set. Images are left out. "
        + "Size the layout for that, or lower the limits in slots.";
}
