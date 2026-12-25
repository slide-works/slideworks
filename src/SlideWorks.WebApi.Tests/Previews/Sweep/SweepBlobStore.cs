using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.PreviewStorage.Sweep;

// The host's blob store, whose delete of one key can be refused or held.
public sealed class SweepBlobStore(IBlobStore inner, SweepBlobStore.Control control) : IBlobStore
{
    public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
        => inner.PutAsync(key, content, contentType, cancellationToken);

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

    public async Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        await control.Gate.PassAsync(key);
        if (key == control.Refused)
        {
            throw new IOException($"Could not delete {key}.");
        }
        await inner.DeleteAsync(key, cancellationToken);
        control.Deleted.Add(key);
    }

    public sealed class Control
    {
        public Gate Gate { get; set; } = new();

        public string? Refused { get; set; }

        public CollectedItems<string> Deleted { get; } = new();
    }
}
