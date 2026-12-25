namespace SlideWorks.WebApi.Features.Previews.Sweep;

// An expired row, locked by the sweep's transaction: the blobs it names, and the statement that deletes it.
public sealed record ExpiredRow(IReadOnlyList<string> BlobKeys, Func<Task> DeleteAsync);
