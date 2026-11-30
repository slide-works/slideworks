using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Makes a two-writer race deterministic on both providers. Once armed it counts the transactions that start, and holds the
// first save that adds an entity matching the predicate until a second transaction has started (Starting fires before the
// provider waits for a lock, so a second writer is seen even when a lock keeps it out). With no lock both writers then reach
// their save; with the lock the second waits and the first goes on. A second transaction that never starts fails the
// held save after Gate.DefaultLimit instead of hanging.
public sealed class HoldFirstSaveUntilSecondTransaction(Func<object, bool> held) : SaveChangesInterceptor, IDbTransactionInterceptor
{
    private readonly TaskCompletionSource _second = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _armed;
    private int _started;
    private int _holding;

    public void Arm() => Interlocked.Exchange(ref _armed, 1);

    public ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
    {
        if (Volatile.Read(ref _armed) == 1 && Interlocked.Increment(ref _started) >= 2)
        {
            _second.TrySetResult();
        }
        return ValueTask.FromResult(result);
    }

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        var matches = eventData.Context?.ChangeTracker.Entries().Any(e => e.State == EntityState.Added && held(e.Entity)) == true;
        if (matches && Volatile.Read(ref _armed) == 1 && Interlocked.Exchange(ref _holding, 1) == 0
            && await Task.WhenAny(_second.Task, Task.Delay(Gate.DefaultLimit, cancellationToken)) != _second.Task)
        {
            throw new TimeoutException($"No second transaction started within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
        }
        return result;
    }
}
