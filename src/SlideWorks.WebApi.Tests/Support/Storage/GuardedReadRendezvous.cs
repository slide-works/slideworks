using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Makes a two-writer race deterministic on Postgres, at a boundary the commands themselves prove. Add one instance to every host
// (ConfigureAppDbContext), Arm it with the lock's name, then start the first writer and await HeldAsync.
//
// The first transaction to run a guarded read (a read command the predicate accepts, inside a transaction) is held right after
// that read has executed: it has read the state it will write from. It is let go once either
//  - a second database context has run a guarded read too, so both writers read before either wrote (nothing serialised them), or
//  - a second database context issues pg_advisory_xact_lock for the named lock (DbWrites.LockAsync, C6), so the second writer is
//    about to queue behind the first and the first may finish.
// Both signals come from the interceptor, so nothing is polled and no other session on the database can release the first writer.
// A lock that is missing leaves the second writer free to read, and the race then loses an update or duplicates a row. A second
// writer that does neither fails the held read with a TimeoutException after Gate.DefaultLimit instead of hanging. Nothing here
// is process-local beyond the interceptor, so it holds across two hosts as across two pods.
public sealed class GuardedReadRendezvous(Func<string, bool> guarded) : DbCommandInterceptor
{
    private readonly TaskCompletionSource _held = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _second = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly Lock _lock = new();
    private Guid? _first;
    private volatile string? _lockName;

    // The advisory lock the writers are expected to queue on (a name only a test knows once it has made its rows).
    public void Arm(string lockName) => _lockName = lockName;

    // Completes when the first writer is held at its guarded read.
    public async Task HeldAsync()
    {
        if (await Task.WhenAny(_held.Task, Task.Delay(Gate.DefaultLimit)) != _held.Task)
        {
            throw new TimeoutException("No writer reached its guarded read.");
        }
    }

    public override InterceptionResult<int> NonQueryExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<int> result)
    {
        NoteLock(command, eventData);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        NoteLock(command, eventData);
        return ValueTask.FromResult(result);
    }

    public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
    {
        NoteLock(command, eventData);
        return result;
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        NoteLock(command, eventData);
        return ValueTask.FromResult(result);
    }

    public override async ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        if (_lockName is null || command.Transaction is null || !guarded(command.CommandText) || eventData.Context is not { } context)
        {
            return result;
        }
        var id = context.ContextId.InstanceId;
        bool holds;
        lock (_lock)
        {
            holds = _first is null;
            if (holds)
            {
                _first = id;
            }
            else if (_first != id)
            {
                _second.TrySetResult();
            }
        }
        if (holds)
        {
            _held.TrySetResult();
            if (await Task.WhenAny(_second.Task, Task.Delay(Gate.DefaultLimit, cancellationToken)) != _second.Task)
            {
                throw new TimeoutException($"No second writer read or asked for the '{_lockName}' lock within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
            }
        }
        return result;
    }

    // The second writer's lock command, seen before it blocks. The first writer's own lock command is not the second asker.
    private void NoteLock(DbCommand command, CommandEventData eventData)
    {
        if (_lockName is not { } name || !command.CommandText.Contains("pg_advisory_xact_lock", StringComparison.Ordinal)
            || !command.Parameters.Cast<DbParameter>().Any(p => p.Value is string value && value == name))
        {
            return;
        }
        var id = eventData.Context?.ContextId.InstanceId;
        lock (_lock)
        {
            if (_first is { } first && first != id)
            {
                _second.TrySetResult();
            }
        }
    }
}
