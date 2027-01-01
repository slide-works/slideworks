using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The app's blob store, which remembers each key it was given and lets a test act around a put.
public sealed class ProbeBlobStore(IBlobStore inner, BlobProbe probe) : IBlobStore
{
    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        probe.Put(key);
        if (probe.ReadInstead is { } read)
        {
            await read(content);
            return 0;
        }

        var size = await inner.PutAsync(key, content, contentType, cancellationToken);
        probe.AfterPut?.Invoke();
        return size;
    }

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => inner.DeleteAsync(key, cancellationToken);
}
