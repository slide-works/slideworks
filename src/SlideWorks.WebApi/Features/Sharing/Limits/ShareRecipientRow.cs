namespace SlideWorks.WebApi.Features.Sharing.Limits;

// The share log, used only to count: one row per email newly added to the people of a deck, playbook or page. Never shown to anyone and never
// searched by email.
public class ShareRecipientRow
{
    public Guid Id { get; set; }

    public Guid SharerId { get; set; }

    // The id of the deck, playbook or page. The column keeps its first name.
    public required string DeckId { get; set; }

    // Normalised by ViewerEmails.Normalize.
    public required string Email { get; set; }

    public DateTimeOffset AddedAt { get; set; }
}
