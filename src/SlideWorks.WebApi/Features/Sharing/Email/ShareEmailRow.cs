namespace SlideWorks.WebApi.Features.Sharing.Email;

// One row per share email sent, counted for the per-recipient daily limit.
public class ShareEmailRow
{
    public Guid Id { get; set; }

    public required string RecipientEmail { get; set; }

    public Guid SharerId { get; set; }

    // The deck, playbook or page the email was about.
    public required string ItemId { get; set; }

    public ShareKind Kind { get; set; } = ShareKind.Deck;

    public DateTimeOffset SentAt { get; set; }
}
