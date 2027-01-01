namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// update_deck_file: the file as it now is.
public sealed record UpdateDeckFileResult(string File, string Name, IReadOnlyList<int> Slides, string? Note);
