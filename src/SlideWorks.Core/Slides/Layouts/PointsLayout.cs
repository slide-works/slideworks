using System.Text.Json;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class PointsLayout
{
    public static LayoutDefinition Definition { get; } = new("points", "100 points slide: each person splits 100 points between 2 to 8 options on their phone while the deck is live. Use it to share out a budget or to weigh priorities, when how much matters and not only the order; use ranking for order alone. With voting 'quadratic' people buy votes instead, and the votes on one option cost their square. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Req("options", new ListSlot(new TextSlot(60), 2, 8), "Each option needs its own text: two that match, ignoring case and spaces at the ends, are refused"),
        Opt("voting", new EnumSlot("points", "quadratic") { Default = "points" }, "'points' (the default) shares out 100 points in fives; 'quadratic' makes n votes on one option cost n x n of the 100 points"),
    ], rules: (slots, path, validation) => ItemsHaveOwnText.Check(slots, "options", "option", path, validation));
}
