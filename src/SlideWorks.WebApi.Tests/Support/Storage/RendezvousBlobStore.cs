using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Holds a host after its ExistsAsync of a key under `prefix` has really answered absent, until the other host has answered
// absent too: two pods that both saw "the blob is not there" before either puts it are made certain instead of hoped for.
// Code that lets the two checks run one after the other cannot pass the gate by luck: the second host's check would find
// the first's blob. The one exception is a save lock, which makes the second host wait before it asks at all; the
// Rendezvous learns that from the lock request (LockObserver) and lets the first host go, so the lock can be tested
// against the gate and a missing lock cannot hide behind it. A gate that neither condition releases fails the waiting
// call with a TimeoutException after Gate.DefaultLimit. Everything else passes straight to the real store.
public sealed class RendezvousBlobStore(IBlobStore inner, RendezvousBlobStore.Rendezvous rendezvous, string prefix) : IBlobStore
{
    public async Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
    {
        var exists = await inner.ExistsAsync(key, cancellationToken);
        if (!exists && key.StartsWith(prefix, StringComparison.Ordinal))
        {
            await rendezvous.ArriveAsync();
        }
        return exists;
    }

    public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken) => inner.PutAsync(key, content, contentType, cancellationToken);

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken) => inner.GetAsync(key, cancellationToken);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken) => inner.OpenAtAsync(key, offset, cancellationToken);

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => inner.DeleteAsync(key, cancellationToken);

    // Shared by the hosts of one test.
    public sealed class Rendezvous(int parties)
    {
        private readonly TaskCompletionSource _released = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _absent;
        private int _locks;

        public bool Released => _released.Task.IsCompletedSuccessfully;

        public async Task ArriveAsync()
        {
            Interlocked.Increment(ref _absent);
            Evaluate();
            if (await Task.WhenAny(_released.Task, Task.Delay(Gate.DefaultLimit)) != _released.Task)
            {
                throw new TimeoutException($"Only {Volatile.Read(ref _absent)} of {parties} hosts found the blob absent within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
            }
        }

        // A host asked for the save lock. When every host has asked, one holds it and the rest are waiting on it.
        public void LockRequested()
        {
            Interlocked.Increment(ref _locks);
            Evaluate();
        }

        private void Evaluate()
        {
            var absent = Volatile.Read(ref _absent);
            if (absent >= parties || (absent >= 1 && Volatile.Read(ref _locks) >= parties))
            {
                _released.TrySetResult();
            }
        }
    }

    // Tells a Rendezvous that a host has asked for an advisory lock whose name starts with `lockPrefix`. Add it to every host
    // (ConfigureAppDbContext).
    public sealed class LockObserver(Rendezvous rendezvous, string lockPrefix) : DbCommandInterceptor
    {
        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Observe(command);
            return ValueTask.FromResult(result);
        }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Observe(command);
            return ValueTask.FromResult(result);
        }

        private void Observe(DbCommand command)
        {
            if (command.CommandText.Contains("pg_advisory_xact_lock", StringComparison.Ordinal)
                && command.Parameters.Cast<DbParameter>().Any(p => p.Value is string name && name.StartsWith(lockPrefix, StringComparison.Ordinal)))
            {
                rendezvous.LockRequested();
            }
        }
    }
}
