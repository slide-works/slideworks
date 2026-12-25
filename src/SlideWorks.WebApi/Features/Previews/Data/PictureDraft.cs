namespace SlideWorks.WebApi.Features.Previews.Data;

// A picture image_guide drew that no deck has used yet, or one that a deck has (UsedInDeckId).
public class PictureDraft
{
    // "img_" plus 10 base62 characters, so it can become a DeckImage with the same id.
    public required string Id { get; set; }

    public Guid OwnerId { get; set; }

    public required string Name { get; set; }

    public required string BlobKey { get; set; }

    public long SizeBytes { get; set; }

    public int Width { get; set; }

    public int Height { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public string? UsedInDeckId { get; set; }
}
