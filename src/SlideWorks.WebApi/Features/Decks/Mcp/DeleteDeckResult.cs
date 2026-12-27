using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// DecksInside went to Trash with the deck; DecksMovedOut are other people's, which came out of it and stay theirs.
public sealed record DeleteDeckResult(
    [property: JsonPropertyName("deleted")] bool Deleted,
    [property: JsonPropertyName("decks_inside")] int DecksInside,
    [property: JsonPropertyName("decks_moved_out")] int DecksMovedOut);
