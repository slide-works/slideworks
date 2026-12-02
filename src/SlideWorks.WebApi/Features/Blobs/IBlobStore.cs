namespace SlideWorks.WebApi.Features.Blobs;

// Files by key (images, template assets, profile photos), in a folder, in Postgres or in S3 (C3). A key is a relative,
// slash-separated path equal to today's layout under SLIDEWORKS_DATA_PATH, such as "images/<deck id>/<image id>". Callers
// build keys from ids they generated, never from user input. Keys that are empty, rooted, or climb out with ".." throw
// ArgumentException (BlobKey).
public interface IBlobStore
{
    // Stores (or replaces) the blob with its content type and returns the number of bytes stored. All or nothing: a content
    // stream that fails leaves the previous blob, if any, untouched, and readers see the old or the new blob whole.
    Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken);

    // Null when the key holds nothing. The caller disposes the content stream.
    Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken);

    // The blob's content from offset to its end; null when the key holds nothing, decided before the method returns. The
    // caller owns and disposes the stream, and disposing it releases everything behind it.
    Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken);

    Task<bool> ExistsAsync(string key, CancellationToken cancellationToken);

    // Removes the blob. A key that holds nothing is not an error.
    Task DeleteAsync(string key, CancellationToken cancellationToken);
}
