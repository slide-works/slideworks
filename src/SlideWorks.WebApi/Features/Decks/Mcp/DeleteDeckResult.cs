using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

public sealed record DeleteDeckResult([property: JsonPropertyName("deleted")] bool Deleted);
