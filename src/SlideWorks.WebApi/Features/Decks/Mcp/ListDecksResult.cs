using SlideWorks.WebApi.Features.Decks.Folders.Views;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// list_decks: { decks: [...], folders: [{ id, name }] }. A wrapper object, because MCP clients refuse structured content
// that is an array. Folders are the caller's own.
public sealed record ListDecksResult(IReadOnlyList<ListedDeck> Decks, IReadOnlyList<DeckFolderView> Folders);
