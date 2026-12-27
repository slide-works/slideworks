using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// pin_deck's result.
public sealed record PinDeckResult(
    [property: JsonPropertyName("deck")] string Deck,
    [property: JsonPropertyName("pinned")] bool Pinned);
