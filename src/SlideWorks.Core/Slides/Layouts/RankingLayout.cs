using System.Text.Json;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class RankingLayout
{
    public static LayoutDefinition Definition { get; } = new("ranking", "Ranking slide: the room puts 3 to 8 items in order on their phones while the deck is live. Use it when the order of all the items matters, or to find one winner the most people can live with; use poll for a quick pick and points to show how much more one matters than another. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Req("items", new ListSlot(new TextSlot(60), 3, 8), "Each item needs its own text: two that match, ignoring case and spaces at the ends, are refused"),
        Opt("find", new EnumSlot("order", "winner") { Default = "order" }, "'order' (the default) shows the items by average place; 'winner' counts in run-off rounds until one item has more than half"),
    ], rules: (slots, path, validation) => ItemsHaveOwnText.Check(slots, "items", "item", path, validation));
}
