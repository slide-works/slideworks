using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Holds the first write that matches `holdAt` after it has run and before its transaction commits, so the first racer sits
// inside its write transaction with its lock (or SQLite's write lock) while the second racer starts. The hold ends when the
// test's `otherwise` completes (the second racer queued on the named lock, or its transaction began on SQLite), or when a
// second command arrives that matches `holdAt` or `releaseOn` (no lock held it back, so the racers are on top of each other).
// A write arrival is counted before it runs, because a second INSERT of the same key blocks on the first until it commits;
// a read arrival is counted after it ran, so the second racer has read the state from before the first commits.
// Bounded by Gate.DefaultLimit: a second racer that never arrives fails the held write with a TimeoutException. Add one
// instance to the host (ConfigureAppDbContext) and call Arm before the race; unarmed, every command passes straight through.
public sealed class WriteHold(Func<string, bool> holdAt, Func<string, bool>? releaseOn = null) : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private TaskCompletionSource? _release;
    private TaskCompletionSource _engaged = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private Task _otherwise = Task.CompletedTask;
    private bool _holding;

    // A write to this table, such as INSERT INTO "OpenRounds" or UPDATE "OpenRounds".
    public static Func<string, bool> Writes(string verb, string table) => sql => sql.Contains($"{verb} \"{table}\"", StringComparison.Ordinal) || sql.Contains($"{verb} INTO \"{table}\"", StringComparison.Ordinal);

    public static Func<string, bool> Reads(string table) => sql => sql.Contains($"FROM \"{table}\"", StringComparison.Ordinal);

    // Completes once the first write is held: the test starts the second racer after it, so the order is fixed.
    public Task Engaged
    {
        get
        {
            lock (_lock)
            {
                return _engaged.Task;
            }
        }
    }

    public void Arm(Task otherwise)
    {
        lock (_lock)
        {
            _holding = false;
            _otherwise = otherwise;
            _engaged = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public void Disarm()
    {
        lock (_lock)
        {
            _release?.TrySetResult();
            _release = null;
        }
    }

    public override InterceptionResult<int> NonQueryExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<int> result)
    {
        Arrive(command.CommandText);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Arrive(command.CommandText);
        return ValueTask.FromResult(result);
    }

    public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
    {
        Arrive(command.CommandText);
        return result;
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        Arrive(command.CommandText);
        return ValueTask.FromResult(result);
    }

    public override async ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        await HoldAsync(command.CommandText, cancellationToken);
        return result;
    }

    public override async ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        await HoldAsync(command.CommandText, cancellationToken);
        return result;
    }

    // Before the command runs: a second matching command (or a release command once held) lets the first go.
    private void Arrive(string sql)
    {
        lock (_lock)
        {
            if (_release != null && _holding && (holdAt(sql) || (IsWrite(sql) && (releaseOn?.Invoke(sql) ?? false))))
            {
                _release.TrySetResult();
            }
        }
    }

    private static bool IsWrite(string sql) => sql.StartsWith("INSERT", StringComparison.Ordinal) || sql.StartsWith("UPDATE", StringComparison.Ordinal) || sql.StartsWith("DELETE", StringComparison.Ordinal);

    // After the command ran: a read that matches releaseOn lets the first go (after it, so it has seen the state from before
    // the first commits); otherwise the first matching command holds.
    private async Task HoldAsync(string sql, CancellationToken cancellationToken)
    {
        Task? hold = null;
        lock (_lock)
        {
            if (_release != null && _holding && !IsWrite(sql) && (releaseOn?.Invoke(sql) ?? false))
            {
                _release.TrySetResult();
            }
            if (_release != null && !_holding && holdAt(sql))
            {
                _holding = true;
                _engaged.TrySetResult();
                hold = Task.WhenAny(_release.Task, _otherwise);
            }
        }
        if (hold != null)
        {
            var bound = Task.Delay(Gate.DefaultLimit, cancellationToken);
            if (await Task.WhenAny(hold, bound) == bound)
            {
                throw new TimeoutException($"The held write was not released within {Gate.DefaultLimit.TotalSeconds:0.#} seconds: the second racer never arrived.");
            }
        }
    }
}
