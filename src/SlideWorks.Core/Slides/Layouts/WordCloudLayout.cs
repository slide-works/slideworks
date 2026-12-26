using SlideWorks.Core.Polls;
using static SlideWorks.Core.Slides.SlotKit;

namespace SlideWorks.Core.Slides.Layouts;

public static class WordCloudLayout
{
    public static LayoutDefinition Definition { get; } = new("word-cloud", "Word cloud slide: a question the room answers on their phones with up to 3 words each, while the deck is live. Words that several people send grow bigger, and a word one typo from another counts with it. The words come from the live session, never from the slots. limit is an optional time limit for each round, 5 to 600 seconds.", LayoutSurface.Light,
    [
        Req("question", new TextSlot(120)),
        Opt("turn", new EnumSlot("none", "some") { Default = "none" }, "'none' (the default) keeps every word level; 'some' turns about one word in three on its side"),
        Opt("limit", new NumberSlot(PollSettingsRules.MIN_LIMIT_SECONDS, PollSettingsRules.MAX_LIMIT_SECONDS, true), "A time limit in seconds: each round closes by itself when it runs out. Leave it out for none"),
    ]);
}
