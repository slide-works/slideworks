namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// What one drawing made: bytes for the blob store, and the JSON the row carries beside them. A font has only the JSON.
public sealed record DrawnResult(byte[]? Bytes, string? ContentType, string? ResultJson);
