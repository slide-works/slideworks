using SlideWorks.Core.Polls;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class OpenTextLayout
{
    public static LayoutDefinition Definition { get; } = new("open-text", "Open-text slide: a question the room answers on their phones with one short answer each, shown as a wall while the deck is live. The answers come from the live session, never from the slots. limit is an optional time limit for each round, 5 to 600 seconds.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Opt("limit", new NumberSlot(PollSettingsRules.MIN_LIMIT_SECONDS, PollSettingsRules.MAX_LIMIT_SECONDS, true), "A time limit in seconds: each round closes by itself when it runs out. Leave it out for none"),
    ]);
}
