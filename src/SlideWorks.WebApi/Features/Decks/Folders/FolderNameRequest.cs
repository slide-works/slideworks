namespace SlideWorks.WebApi.Features.Decks.Folders;

// POST /api/folders and PUT /api/folders/{id} (C4). Name is nullable so a missing one reaches IDeckFolders, which words
// the refusal.
public sealed record FolderNameRequest(string? Name);
