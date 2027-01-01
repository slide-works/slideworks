using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles.Data;

// One set of bytes of a file, never changed once stored. The blob is at DeckFileStore.BlobKeyOf(deck id, Id).
public class DeckFileVersion
{
    public Guid Id { get; set; }

    public required string FileId { get; set; }

    // From 1, unique in the file.
    public int Number { get; set; }

    public long Bytes { get; set; }

    // Lowercase hex.
    public required string Sha256 { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public required string ActorName { get; set; }

    public ActorKind ActorKind { get; set; }

    // The person's User.Id, or for an agent the person it acted for.
    public Guid? ActorUserId { get; set; }

    public ActorVia Via { get; set; }
}
