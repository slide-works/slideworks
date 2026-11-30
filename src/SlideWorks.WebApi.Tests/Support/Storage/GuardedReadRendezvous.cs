using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Makes a two-writer race deterministic on Postgres, at a boundary the database itself proves. Add one instance to every host
// (ConfigureAppDbContext), Arm it with the database's connection string and the lock's name, then start the first writer and await HeldAsync.
//
// The first transaction to run a guarded read (a read command the predicate accepts, inside a transaction) is held right after
// that read has executed: it has read the state it will write from. It is let go once either
//  - a second database context has run a guarded read too, so both writers read before either wrote (nothing serialised them), or
//  - a session is queued, not granted, on the named advisory lock (pg_locks), so the second writer is provably waiting for the
//    first and the first may finish.
// A lock that is missing leaves the second writer free to read, and the race then loses an update or duplicates a row. A second
// writer that does neither fails the held read with a TimeoutException after Gate.DefaultLimit instead of hanging. Nothing here
// is process-local, so it holds across two hosts as across two pods.
public sealed class GuardedReadRendezvous(Func<string, bool> guarded) : DbCommandInterceptor
{
    private readonly TaskCompletionSource _held = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _second = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly Lock _lock = new();
    private Guid? _first;
    private volatile string? _connectionString;
    private volatile string _lockName = "";

    // The database to watch and the advisory lock the writers are expected to queue on (a name only a test knows once it has made its rows).
    public void Arm(string connectionString, string lockName)
    {
        _lockName = lockName;
        _connectionString = connectionString;
    }

    // Completes when the first writer is held at its guarded read.
    public async Task HeldAsync()
    {
        if (await Task.WhenAny(_held.Task, Task.Delay(Gate.DefaultLimit)) != _held.Task)
        {
            throw new TimeoutException("No writer reached its guarded read.");
        }
    }

    public override async ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        if (_connectionString is not { } connectionString || command.Transaction is null || !guarded(command.CommandText) || eventData.Context is not { } context)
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
            await ReleasedAsync(connectionString);
        }
        return result;
    }

    private async Task ReleasedAsync(string connectionString)
    {
        await using var watcher = new NpgsqlConnection(connectionString);
        await watcher.OpenAsync();
        using var limit = new CancellationTokenSource(Gate.DefaultLimit);
        while (!_second.Task.IsCompleted)
        {
            if (await QueuedAsync(watcher, limit.Token))
            {
                return;
            }
            try
            {
                await Task.WhenAny(_second.Task, Task.Delay(TimeSpan.FromMilliseconds(20), limit.Token));
            }
            catch (OperationCanceledException)
            {
                throw new TimeoutException($"No second writer read or queued on the '{_lockName}' lock within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
            }
        }
    }

    // pg_advisory_xact_lock(hashtext(name)) is the lock's key: classid holds the high 32 bits and objid the low 32.
    private async Task<bool> QueuedAsync(NpgsqlConnection watcher, CancellationToken cancellationToken)
    {
        await using var command = new NpgsqlCommand(
            "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND objid = (hashtext(@name)::bigint & 4294967295)::oid", watcher);
        command.Parameters.AddWithValue("name", _lockName);
        return Convert.ToInt64(await command.ExecuteScalarAsync(cancellationToken)) > 0;
    }
}
