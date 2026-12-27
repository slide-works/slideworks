using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Sharing.Sources;

// Who a deck is open to, from all its sources (SW-1922 C2): the level, the people by email and the teams by id, each with
// their access. At level private the lists are the deck's own kept ones, which give nobody anything.
public sealed record DeckReach(
    DeckSharing Level,
    IReadOnlyDictionary<string, DeckViewerAccess> People,
    IReadOnlyDictionary<string, DeckViewerAccess> Teams)
{
    // The live parent these were joined with, or null. It comes from the same reads as the lists, so a caller that read the
    // deck's parent separately can tell whether it has moved since. Set by ReachAsync only.
    public string? MadeFromParentId { get; init; }

    public SharingSummary ToSummary() => SharingSummary.From(Level, People.Count, Teams.Count);

    // True when this opens the deck to more than before did: the link is new, someone gets write they lacked, or, unless
    // anyone with the link could read it before, someone gets read they lacked.
    public bool GivesMoreThan(DeckReach before)
    {
        if (Level == DeckSharing.Private)
        {
            return false;
        }
        if (Level == DeckSharing.Link && before.Level != DeckSharing.Link)
        {
            return true;
        }
        var listsCounted = before.Level != DeckSharing.Private;
        var readIsNew = before.Level != DeckSharing.Link;
        return HasMore(People, listsCounted ? before.People : null, readIsNew)
            || HasMore(Teams, listsCounted ? before.Teams : null, readIsNew);
    }

    private static bool HasMore(
        IReadOnlyDictionary<string, DeckViewerAccess> now, IReadOnlyDictionary<string, DeckViewerAccess>? before, bool readIsNew)
        => now.Any(entry => before is not null && before.TryGetValue(entry.Key, out var had)
            ? entry.Value > had
            : entry.Value == DeckViewerAccess.Write || readIsNew);
}
