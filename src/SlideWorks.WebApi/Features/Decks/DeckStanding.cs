using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Decks;

// Where a deck stands for one caller (SW-1922 C3): the level and counts they are shown, its parent when they have that
// deck too, their own folder and pin, and whether it is their deck inside a parent they can't open.
public sealed record DeckStanding(SharingSummary Sharing, string? Parent, string? Folder, bool Pinned, bool HiddenParent);
