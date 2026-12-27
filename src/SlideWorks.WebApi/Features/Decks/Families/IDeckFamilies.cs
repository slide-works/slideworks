namespace SlideWorks.WebApi.Features.Decks.Families;

// Puts a deck inside a parent and takes it out (C5): the REST route and the set_parent MCP tool both call this.
public interface IDeckFamilies
{
    Task<DeckMoveResult> MoveAsync(string deckId, DeckMoveRequest request);

    // set_parent's move: a null parentId takes the deck out. It reads the current parent itself, a hidden one too, and
    // a deck taken out keeps the folder the family was in for the caller.
    Task<DeckMoveResult> SetParentAsync(string deckId, string? parentId);
}
