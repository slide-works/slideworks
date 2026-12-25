using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Features.Previews.Store;

public static class PreviewBlobs
{
    // For blobs no row names any more. What led here is already saved, so a delete that fails must not fail the call:
    // every key is tried, and a blob the store refuses to delete stays behind. The caller can't cancel it. A store's
    // error may name the key, so only the types and a count are logged.
    public static async Task DeleteLeftoversAsync(this IBlobStore blobs, IReadOnlyList<string> keys, ILogger logger)
    {
        var failures = new List<string>();
        foreach (var key in keys)
        {
            try
            {
                await blobs.DeleteAsync(key, CancellationToken.None);
            }
            catch (Exception exception)
            {
                failures.Add(exception.GetType().Name);
            }
        }
        if (failures.Count > 0)
        {
            logger.LogWarning(
                "Could not delete {Count} preview blobs: {ExceptionTypes}", failures.Count, string.Join(", ", failures.Distinct()));
        }
    }
}
