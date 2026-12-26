using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class GridLayout
{
    public static LayoutDefinition Definition { get; } = new("grid", "2x2 grid slide: each person places 1 to 8 ideas on two axes, on their phone, while the deck is live. Use it to sort ideas by two things at once, such as value against effort; use scales to rate them on one thing and ranking to put them in order. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Req("items", new ListSlot(new TextSlot(60), 1, 8), "Each idea needs its own text: two that match, ignoring case and spaces at the ends, are refused"),
        Req("x", new ListSlot(new TextSlot(24), 2, 2), "The labels of the axis across: exactly two, the low end (left) first, such as ['Low effort', 'High effort']"),
        Req("y", new ListSlot(new TextSlot(24), 2, 2), "The labels of the axis up: exactly two, the low end (bottom) first, such as ['Low value', 'High value']"),
    ], rules: (slots, path, validation) => ItemsHaveOwnText.Check(slots, "items", "idea", path, validation));
}
