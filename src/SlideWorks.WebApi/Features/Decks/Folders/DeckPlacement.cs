namespace SlideWorks.WebApi.Features.Decks.Folders;

// Where one person keeps one deck, their own or one shared with them: a folder and a pin. The row is updated, never
// removed.
public class DeckPlacement
{
    public Guid UserId { get; set; }

    public required string DeckId { get; set; }

    // Null for no folder. A folder with DeletedAt set reads the same way.
    public string? FolderId { get; set; }

    // Null when the deck isn't pinned.
    public DateTimeOffset? PinnedAt { get; set; }
}
