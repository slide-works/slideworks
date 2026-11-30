using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Tells a test when a second transaction asks Postgres for one named write lock (DbWrites.LockAsync, C6): SecondAsked
// completes at the second pg_advisory_xact_lock command for that exact name, before it blocks. The first asker holds the
// lock, so the second is the one that queues. Other names and other waiters are ignored. Add one instance to the host
// (ConfigureAppDbContext) and call Watch(name) before the race starts.
public sealed class AdvisoryLockWatch : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private string? _name;
    private int _asks;
    private TaskCompletionSource _second = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task SecondAsked
    {
        get
        {
            lock (_lock)
            {
                return _second.Task;
            }
        }
    }

    public void Watch(string name)
    {
        lock (_lock)
        {
            _name = name;
            _asks = 0;
            _second = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public override InterceptionResult<int> NonQueryExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<int> result)
    {
        Note(command);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Note(command);
        return ValueTask.FromResult(result);
    }

    public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
    {
        Note(command);
        return result;
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        Note(command);
        return ValueTask.FromResult(result);
    }

    private void Note(DbCommand command)
    {
        lock (_lock)
        {
            if (_name == null || !command.CommandText.Contains("pg_advisory_xact_lock", StringComparison.Ordinal))
            {
                return;
            }
            if (command.Parameters.Cast<DbParameter>().Any(p => p.Value is string value && value == _name) && ++_asks >= 2)
            {
                _second.TrySetResult();
            }
        }
    }
}
