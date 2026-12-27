using SlideWorks.WebApi.Features.Decks.Folders.Views;

namespace SlideWorks.WebApi.Features.Decks.Views;

// GET /api/decks: the decks library screen (src/contracts/screens/decks-library.json). The caller's own decks, the
// decks shared with them by name, and whether to show the "connect an agent" card.
// Folders are the caller's own, by name ignoring case, then id (C3).
public sealed record DecksLibraryView(
    IReadOnlyList<DeckRow> Decks,
    IReadOnlyList<SharedDeckRow> SharedWithMe,
    IReadOnlyList<DeckFolderView> Folders,
    ConnectAgent Connect);
