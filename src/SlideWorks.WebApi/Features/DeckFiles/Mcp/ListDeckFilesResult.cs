namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// list_deck_files: the deck's files, and how long the download addresses stay open, in words.
public sealed record ListDeckFilesResult(IReadOnlyList<ListedDeckFile> Files, string Expires);
