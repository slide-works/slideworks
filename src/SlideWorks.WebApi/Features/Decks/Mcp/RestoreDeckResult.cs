using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

public sealed record RestoreDeckResult([property: JsonPropertyName("restored")] bool Restored);
