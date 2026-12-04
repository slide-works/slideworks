using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Holds each host's migration at the advisory lock (DatabaseMigrator) until `parties` hosts have reached it, then lets them all go: the
// moment two pods starting together both ask for the lock is made certain instead of hoped for. It also counts the
// migrations recorded in the history table, across all hosts: serialised hosts record each migration once. Add one instance to every
// host (ConfigureAppDbContext); a host that never reaches the lock makes the others fail after Gate.DefaultLimit.
public sealed class MigrationLockRendezvous(int parties) : DbCommandInterceptor
{
    private readonly TaskCompletionSource _allArrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _arrived;
    private int _recorded;

    public int Arrivals => Volatile.Read(ref _arrived);

    public int Recorded => Volatile.Read(ref _recorded);

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        await ArriveIfLockAsync(command);
        return result;
    }

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        await ArriveIfLockAsync(command);
        return result;
    }

    public override async ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<object> result, CancellationToken cancellationToken = default)
    {
        await ArriveIfLockAsync(command);
        return result;
    }

    private async Task ArriveIfLockAsync(DbCommand command)
    {
        if (command.CommandText.Contains("INSERT INTO \"__EFMigrationsHistory\"", StringComparison.OrdinalIgnoreCase))
        {
            Interlocked.Increment(ref _recorded);
        }
        if (!command.CommandText.Contains("pg_advisory_lock", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }
        if (Interlocked.Increment(ref _arrived) >= parties)
        {
            _allArrived.TrySetResult();
        }
        if (await Task.WhenAny(_allArrived.Task, Task.Delay(Gate.DefaultLimit)) != _allArrived.Task)
        {
            throw new TimeoutException($"Only {Arrivals} of {parties} hosts reached the migration lock within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
        }
    }
}
