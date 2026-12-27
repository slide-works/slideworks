using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Families;

// PUT /api/decks/{id}/parent (C5). All three fields are required, so a body that leaves one out is a 400 and never reads as
// a move out. FromParentId is the parent the caller last saw.
public sealed record DeckMoveRequest(
    [property: JsonRequired] string? ParentId,
    [property: JsonRequired] string? FolderId,
    [property: JsonRequired] string? FromParentId);
