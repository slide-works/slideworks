using System.Collections.Concurrent;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// Blobs in memory, so a test can see that bytes were written and that none are left.
public sealed class MemoryBlobStore : IBlobStore
{
    private readonly ConcurrentDictionary<string, (byte[] Bytes, string ContentType)> _blobs = new();
    private readonly ConcurrentQueue<string> _puts = new();

    // Every key ever written, in order.
    public IReadOnlyList<string> Puts => [.. _puts];

    // The keys that still hold something.
    public IReadOnlyList<string> Keys => [.. _blobs.Keys];

    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        using var bytes = new MemoryStream();
        await content.CopyToAsync(bytes, cancellationToken);
        _blobs[key] = (bytes.ToArray(), contentType);
        _puts.Enqueue(key);
        return bytes.Length;
    }

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) =>
        Task.FromResult(_blobs.TryGetValue(key, out var blob) ? new BlobContent(new MemoryStream(blob.Bytes), blob.ContentType) : null);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => Task.FromResult(_blobs.ContainsKey(key));

    public Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        _blobs.TryRemove(key, out _);
        return Task.CompletedTask;
    }
}
