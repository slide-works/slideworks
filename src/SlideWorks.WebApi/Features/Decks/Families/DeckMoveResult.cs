using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Decks.Families;

// What a move did (src/contracts/screens/deck-move.json). PreviousParentId and PreviousFolderId are what Undo sends back;
// NewAccess is set when the move opened the deck to more people (C5).
public sealed record DeckMoveResult(string? ParentId, string? PreviousParentId, string? PreviousFolderId, SharingSummary? NewAccess);
