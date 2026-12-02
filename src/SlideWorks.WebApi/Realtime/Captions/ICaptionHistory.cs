namespace SlideWorks.WebApi.Realtime.Captions;

// The last finals sent to each language group of a deck, for a guest who joins mid-talk. In ILiveStore, per run, so a guest on
// any pod gets the lines whichever pod spoke them.
public interface ICaptionHistory
{
    // A final sent to a language group (Group set) in the run. A line with a seq already kept replaces it when its revision is
    // higher; lines of an older run are replaced.
    Task AddAsync(CaptionLine line, Guid runId);

    // Oldest first, at most 3. Empty when the room is Off or the lines belong to another run.
    Task<IReadOnlyList<CaptionLine>> RecentAsync(string deckId, string group);
}
