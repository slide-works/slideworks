namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// A download address: the token's hash, the version it gives and the person it was issued for.
public class DeckFileDownload
{
    public required string TokenHash { get; set; }

    public required string FileId { get; set; }

    public Guid VersionId { get; set; }

    public Guid UserId { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
}
