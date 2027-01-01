namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// A deck's live files, by first slide number (files with no slide last), then by name, with the two limits.
public sealed record DeckFilesView(IReadOnlyList<DeckFileView> Items, int Max, long BytesMax);
