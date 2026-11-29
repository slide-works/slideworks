using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// The last finals sent to each language group of a deck, for a guest who joins mid-talk (C5). Memory only; a deck's history
// is dropped when its room goes Off or starts a new run.
[RegisterSingleton(For = typeof(ICaptionHistory))]
public sealed class CaptionHistory : ICaptionHistory
{
    public const int KEEP = 3;

    private readonly Lock _gate = new();
    private readonly Dictionary<string, DeckLines> _decks = new(StringComparer.Ordinal);
    private readonly ICaptionsRoom _rooms;

    public CaptionHistory(ICaptionsRoom rooms)
    {
        _rooms = rooms;
        rooms.Changed += OnRoomChanged;
    }

    public void Add(CaptionLine line)
    {
        if (line.Group is not { } group || line.Kind != CaptionKind.Final)
        {
            return;
        }
        lock (_gate)
        {
            if (!_decks.TryGetValue(line.DeckId, out var deck))
            {
                deck = new DeckLines(_rooms.Current(line.DeckId).RunId);
                _decks[line.DeckId] = deck;
            }
            if (!deck.Groups.TryGetValue(group, out var lines))
            {
                lines = [];
                deck.Groups[group] = lines;
            }
            var at = lines.FindIndex(kept => kept.Seq == line.Seq);
            if (at >= 0)
            {
                if (line.Revision > lines[at].Revision)
                {
                    lines[at] = line;
                }
                return;
            }
            lines.Add(line);
            lines.Sort((a, b) => a.Seq.CompareTo(b.Seq));
            if (lines.Count > KEEP)
            {
                lines.RemoveRange(0, lines.Count - KEEP);
            }
        }
    }

    public IReadOnlyList<CaptionLine> Recent(string deckId, string group)
    {
        lock (_gate)
        {
            return _decks.TryGetValue(deckId, out var deck) && deck.Groups.TryGetValue(group, out var lines) ? [.. lines] : [];
        }
    }

    private void OnRoomChanged(string deckId, CaptionsRoomState state)
    {
        lock (_gate)
        {
            if (_decks.TryGetValue(deckId, out var deck) && (state.State == CaptionsRunState.Off || deck.RunId != state.RunId))
            {
                _decks.Remove(deckId);
            }
        }
    }

    private sealed class DeckLines(Guid runId)
    {
        public Guid RunId { get; } = runId;

        public readonly Dictionary<string, List<CaptionLine>> Groups = new(StringComparer.Ordinal);
    }
}
