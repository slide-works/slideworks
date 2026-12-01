using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Captions;

// The last finals sent to each language group of a deck, for a guest who joins mid-talk (C5): one ILiveStore value per deck and
// group, carrying the run id. Nothing clears it: a read honours the lines only while the room is not Off and is in the same
// run, a write replaces the lines of a different run only when its run is the room's active one (so a delayed write of an older run is dropped), and the key's TTL ends the rest. So no key has to be listed to clear a deck.
[RegisterSingleton(For = typeof(ICaptionHistory))]
public sealed class CaptionHistory(ICaptionsRoom rooms, ILiveStore store) : ICaptionHistory
{
    public const int KEEP = 3;

    public async Task AddAsync(CaptionLine line, Guid runId)
    {
        if (line.Group is not { } group || line.Kind != CaptionKind.Final)
        {
            return;
        }
        var key = LiveKeys.CaptionsHistory(line.DeckId, group);
        var stored = await store.GetAsync<StoredLines>(key);
        var sameRun = stored is not null && stored.Value.RunId == runId;
        if (stored is not null && !sameRun && !await IsActiveRunAsync(line.DeckId, runId))
        {
            // A delayed write of an older run: the history belongs to the run the room is in now.
            return;
        }
        var lines = sameRun ? [.. stored!.Value.Lines] : new List<CaptionLine>();
        var at = lines.FindIndex(kept => kept.Seq == line.Seq);
        if (at >= 0)
        {
            if (line.Revision <= lines[at].Revision)
            {
                return;
            }
            lines[at] = line;
        }
        else
        {
            lines.Add(line);
            lines.Sort((a, b) => a.Seq.CompareTo(b.Seq));
            if (lines.Count > KEEP)
            {
                lines.RemoveRange(0, lines.Count - KEEP);
            }
        }
        // Written against the version read: a refusal means a concurrent writer (a hand-over to another pod, or this holder's lease
        // having lapsed) moved it, and the write fails rather than merging over newer state (C5).
        if (!await store.CompareAndSetAsync(key, stored?.Version ?? 0, new StoredLines(runId, lines), LiveKeys.AreaTtl))
        {
            throw new LiveUnavailableException($"The caption history of {line.DeckId} changed while its writer was working on it.", null);
        }
    }

    private async Task<bool> IsActiveRunAsync(string deckId, Guid runId)
    {
        var room = await rooms.CurrentAsync(deckId);
        return room.State != CaptionsRunState.Off && room.RunId == runId;
    }

    public async Task<IReadOnlyList<CaptionLine>> RecentAsync(string deckId, string group)
    {
        var room = await rooms.CurrentAsync(deckId);
        if (room.State == CaptionsRunState.Off)
        {
            return [];
        }
        var stored = await store.GetAsync<StoredLines>(LiveKeys.CaptionsHistory(deckId, group));
        // Neither Group nor DeckId is written (CaptionLine, AudienceEvent), so both are put back from the key.
        return stored is not null && stored.Value.RunId == room.RunId ? [.. stored.Value.Lines.Select(line => line with { DeckId = deckId, Group = group })] : [];
    }

    private sealed record StoredLines(Guid RunId, List<CaptionLine> Lines);
}
