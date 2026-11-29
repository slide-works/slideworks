namespace SlideWorks.WebApi.Realtime.Captions;

// The last finals sent to each language group of a deck, for a guest who joins mid-talk. In memory, per run, never stored.
public interface ICaptionHistory
{
    // A final sent to a language group (Group set). A line with a seq already kept replaces it when its revision is higher.
    void Add(CaptionLine line);

    // Oldest first, at most 3.
    IReadOnlyList<CaptionLine> Recent(string deckId, string group);
}
