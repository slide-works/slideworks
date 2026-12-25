using System.Collections.Concurrent;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

// The host's blob store, remembering what was put in it: a blob store has no listing, so this is how a test finds a blob
// no row names. It can also refuse deletes, with an error that names the key as a real store's may.
public sealed class PreviewBlobStore(IBlobStore inner, PreviewBlobStore.Log log) : IBlobStore
{
    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        var size = await inner.PutAsync(key, content, contentType, cancellationToken);
        log.Put(key);
        return size;
    }

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => inner.ExistsAsync(key, cancellationToken);

    public Task DeleteAsync(string key, CancellationToken cancellationToken)
        => log.TakeRefusal() ? throw new IOException($"Could not delete {key}.") : inner.DeleteAsync(key, cancellationToken);

    public sealed class Log
    {
        private int _refusals;

        private readonly ConcurrentQueue<string> _puts = new();

        public IReadOnlyCollection<string> Puts => _puts;

        public void Put(string key) => _puts.Enqueue(key);

        public void RefuseNextDelete() => Interlocked.Exchange(ref _refusals, 1);

        public bool TakeRefusal() => Interlocked.Exchange(ref _refusals, 0) == 1;
    }
}
