using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The blob store as the copies read it: it counts the reads, holds the next one at Reads, and can answer in the store's
// place. A key it doesn't hold is missing.
public sealed class CopySourceBlobStore : IBlobStore
{
    private readonly Dictionary<string, byte[]> _blobs = [];
    private int _opened;

    public Gate Gate { get; } = new();

    public int Opened => _opened;

    // Answers the next read once, then the store answers again.
    public Func<Stream>? NextRead { get; set; }

    public Guid Add(string deck, byte[] bytes)
    {
        var versionId = Guid.NewGuid();
        _blobs[DeckFileStore.BlobKeyOf(deck, versionId)] = bytes;
        return versionId;
    }

    public async Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _opened);
        await Gate.PassAsync(key);
        if (NextRead is { } read)
        {
            NextRead = null;
            return read();
        }

        return _blobs.TryGetValue(key, out var bytes) ? new MemoryStream(bytes, writable: false) : null;
    }

    public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
        => throw new NotSupportedException();

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();
}
