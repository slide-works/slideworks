using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.Sharing.Sources;

// Where a deck's access comes from (SW-1922 C2): the deck itself and the live parent it is inside. One level only, and a
// parent never gains anything from a deck inside it. DeckAccess applies its rules to each source and takes the highest.
public interface IDeckSources
{
    // The deck and its live parent; nothing for an unknown or deleted deck.
    IQueryable<Deck> Of(string deckId);

    // Whether anyone with the link can open the deck, through its own sharing or its live parent's.
    Task<bool> IsOpenByLinkAsync(string deckId);

    // Whether any live deck among these, or its live parent, is shared by link or is given to this person: named on a
    // source that isn't private, themselves or through a team, or a parent of theirs holding another person's deck. A
    // deck's own owner is not asked about.
    Task<bool> AnyOpenToAsync(IQueryable<Deck> among, string? email);

    // Who each deck is open to, from all its sources. An unknown or deleted id is left out.
    Task<IReadOnlyDictionary<string, DeckReach>> ReachAsync(IReadOnlyCollection<string> deckIds);

    // What is shared with this person, by deck id: every live deck of someone else's that names them or a team of theirs
    // through a source that isn't private, or that is inside a live parent they own. Holding a link isn't enough.
    Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email);

    // Whether NamedToAsync would answer this deck, asked of its sources alone.
    Task<bool> IsNamedToAsync(string deckId, string email);

    // Whether the deck is in this person's library (C2): a live deck they own, or one NamedToAsync would answer for their
    // email. A blank email is named nowhere, and holding a link isn't enough.
    Task<bool> IsInLibraryAsync(string deckId, Guid userId, string? email);

    // The live parent's part of the reach alone, or null when there is no live parent or that part gives nobody anything.
    Task<DeckReach?> ThroughParentAsync(string deckId);
}
