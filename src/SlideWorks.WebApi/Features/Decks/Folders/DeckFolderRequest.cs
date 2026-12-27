using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Folders;

// PUT /api/decks/{id}/folder (C4). The field is required; null takes the deck out of its folder.
public sealed record DeckFolderRequest([property: JsonRequired] string? FolderId);
