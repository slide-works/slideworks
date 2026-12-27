using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// set_parent's result: the parent the deck is in now, and who that parent is open to when the move opened the deck to
// more people. It never names the parent the deck came from, which its owner may no longer be able to see.
public sealed record SetParentResult(
    [property: JsonPropertyName("parent")] string? Parent,
    [property: JsonPropertyName("now_shared_with")] SharingSummary? NowSharedWith)
{
    public static SetParentResult From(DeckMoveResult move) => new(move.ParentId, move.NewAccess);
}
