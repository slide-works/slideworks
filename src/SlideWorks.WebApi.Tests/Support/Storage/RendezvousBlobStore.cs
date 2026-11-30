using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Holds each host's first ExistsAsync of a key under `prefix` until `parties` hosts have reached it (or `limit` has
// passed), then lets them go: two pods that both ask "is the blob there?" before either puts it are made certain instead of
// hoped for. A save that takes turns (a lock) never lets the second host arrive while the first waits, so the first goes on
// after `limit`; that is the bounded wait, not a sleep. Everything else passes straight to the real store.
public sealed class RendezvousBlobStore(IBlobStore inner, RendezvousBlobStore.Rendezvous rendezvous, string prefix) : IBlobStore
{
    public async Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
    {
        if (key.StartsWith(prefix, StringComparison.Ordinal))
        {
            await rendezvous.ArriveAsync();
        }
        return await inner.ExistsAsync(key, cancellationToken);
    }

    public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken) => inner.PutAsync(key, content, contentType, cancellationToken);

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => inner.DeleteAsync(key, cancellationToken);

    // Shared by the hosts of one test.
    public sealed class Rendezvous(int parties, TimeSpan limit)
    {
        private readonly TaskCompletionSource _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _arrived;

        public int Arrivals => Volatile.Read(ref _arrived);

        public async Task ArriveAsync()
        {
            if (Interlocked.Increment(ref _arrived) >= parties)
            {
                _all.TrySetResult();
            }
            await Task.WhenAny(_all.Task, Task.Delay(limit));
        }
    }
}
