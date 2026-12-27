using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Folders;

// PUT /api/decks/{id}/pin (C4).
public sealed record DeckPinRequest([property: JsonRequired] bool Pinned);
