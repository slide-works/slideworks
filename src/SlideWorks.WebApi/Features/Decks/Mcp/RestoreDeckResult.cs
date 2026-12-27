using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// DecksInside is how many decks came back with the deck.
public sealed record RestoreDeckResult(
    [property: JsonPropertyName("restored")] bool Restored,
    [property: JsonPropertyName("decks_inside")] int DecksInside);
