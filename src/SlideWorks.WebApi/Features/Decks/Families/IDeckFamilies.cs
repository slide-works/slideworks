namespace SlideWorks.WebApi.Features.Decks.Families;

// Puts a deck inside a parent and takes it out (C5): the REST route and the set_parent MCP tool both call this.
public interface IDeckFamilies
{
    Task<DeckMoveResult> MoveAsync(string deckId, DeckMoveRequest request);
}
