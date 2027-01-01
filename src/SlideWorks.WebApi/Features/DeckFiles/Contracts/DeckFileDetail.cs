namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// GET /api/decks/{id}/files/{file}: the file and its versions, newest first.
public sealed record DeckFileDetail(DeckFileView File, IReadOnlyList<DeckFileVersionView> Versions);
