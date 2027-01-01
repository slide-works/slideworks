namespace SlideWorks.WebApi.Features.DeckFiles;

// Bytes that are in the blob store and not yet in a row. Sha256 is lowercase hex.
public sealed record ReceivedFile(Guid VersionId, long Bytes, string Sha256);
