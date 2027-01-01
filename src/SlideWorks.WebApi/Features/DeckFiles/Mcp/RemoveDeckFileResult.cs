namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// remove_deck_file: the file that was removed.
public sealed record RemoveDeckFileResult(string File, bool Removed);
