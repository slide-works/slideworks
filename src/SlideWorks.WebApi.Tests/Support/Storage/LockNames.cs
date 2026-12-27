using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// The names of the Postgres advisory locks asked for, in the order they were asked for. SQLite takes none.
public sealed class LockNames : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private readonly List<string> _taken = [];

    public IReadOnlyList<string> Taken
    {
        get
        {
            lock (_lock)
            {
                return [.. _taken];
            }
        }
    }

    public void Clear()
    {
        lock (_lock)
        {
            _taken.Clear();
        }
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        if (command.CommandText.Contains("pg_advisory_xact_lock", StringComparison.Ordinal))
        {
            lock (_lock)
            {
                _taken.Add((string)command.Parameters[0].Value!);
            }
        }
        return ValueTask.FromResult(result);
    }
}
