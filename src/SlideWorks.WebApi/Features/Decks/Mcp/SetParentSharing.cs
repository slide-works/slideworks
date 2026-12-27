using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// set_parent's now_shared_with (C5): the level, and how many people and teams the parent is open to. Counts and never
// names, because only a deck's owner may see who else it lets in.
public sealed record SetParentSharing(
    [property: JsonPropertyName("level")] DeckSharing Level,
    [property: JsonPropertyName("people")] int People,
    [property: JsonPropertyName("teams")] int Teams)
{
    public static SetParentSharing From(SharingSummary summary) => new(summary.Level, summary.ViewerCount, summary.TeamCount);
}
