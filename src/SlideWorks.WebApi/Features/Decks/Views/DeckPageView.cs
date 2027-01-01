using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.Join.Views;
using SlideWorks.WebApi.Features.Look.Views;

namespace SlideWorks.WebApi.Features.Decks.Views;

// GET /api/decks/{id}: the deck page (src/contracts/screens/deck-page.json). PlayUrl is root-relative: /d/{id}/{slug}.
// Activity is newest first, at most 50 entries. Revision is the deck's change counter; Look is the deck's look with its
// chrome overrides and contrast summary (L6). CanEdit says whether the caller may edit the deck and Access is "owner", "write"
// or "read" (C4); IsOwner keeps its meaning. CanComment is IDeckAccess.CanCommentAsync (SW-2070); the deck page is for
// editors only, so it is true in practice today, but is still read from the access check rather than assumed.
// TalkMinutes is the deck's talk length, null without one.
// OwnerName and OwnerAvatar say whose deck it is. DecksInside is the live decks inside, newest change first, and is empty
// for anyone but the owner (C8). Files is the deck's live files, always present.
public sealed record DeckPageView(
    string Id,
    string Slug,
    string Title,
    string? Author,
    long Revision,
    bool IsOwner,
    bool CanEdit,
    bool CanComment,
    string Access,
    string PlayUrl,
    JoinView Join,
    SharingSummary Sharing,
    IReadOnlyList<DeckPart> Parts,
    DeckLookView Look,
    IReadOnlyList<DeckPageSlide> Slides,
    IReadOnlyList<ActivityRow> Activity,
    IReadOnlyList<SlideFinding> Findings,
    int? TalkMinutes,
    string OwnerName,
    AvatarView OwnerAvatar,
    IReadOnlyList<DeckInsideRow> DecksInside,
    DeckFilesView Files);
