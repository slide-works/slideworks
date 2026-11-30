using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Runs one action just before the next SELECT from a table. The action runs once and disarms first, so the reads and writes
// it makes through the same host don't trigger it again. Add one instance to the host (ConfigureAppDbContext) and call Arm
// before the call under test.
public sealed class BeforeReadAction(string table) : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private Func<Task>? _action;

    public void Arm(Func<Task> action)
    {
        lock (_lock)
        {
            _action = action;
        }
    }

    public void Disarm()
    {
        lock (_lock)
        {
            _action = null;
        }
    }

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        Func<Task>? action = null;
        lock (_lock)
        {
            if (_action != null && command.CommandText.Contains($"FROM \"{table}\"", StringComparison.Ordinal))
            {
                action = _action;
                _action = null;
            }
        }
        if (action != null)
        {
            await action();
        }
        return result;
    }
}
