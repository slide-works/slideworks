namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// An upload address given to an agent: the token's hash, and what the anonymous PUT that spends it does.
public class DeckFileUpload
{
    public required string TokenHash { get; set; }

    public required string DeckId { get; set; }

    // No foreign key: for a new file the row does not exist until the bytes are in.
    public required string FileId { get; set; }

    // True for the next version of a file that exists.
    public bool Replaces { get; set; }

    public required string Name { get; set; }

    // Null here, in SlideIdsJson and in ToAudience means not given.
    public string? Note { get; set; }

    public string? SlideIdsJson { get; set; }

    public bool? ToAudience { get; set; }

    public Guid UserId { get; set; }

    // The agent's name.
    public required string ActorName { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }
}
