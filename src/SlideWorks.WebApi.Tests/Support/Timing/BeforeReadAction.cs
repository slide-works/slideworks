using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Runs one action just before the next SELECT from a table (or, with skip, the one after that many reads of it). The action runs once and disarms first, so the reads and writes
// it makes through the same host don't trigger it again. Add one instance to the host (ConfigureAppDbContext) and call Arm
// before the call under test. The host's background work reads tables too (the audience feed reads the deck after every
// DeckChanged), so with skip give a filter: only reads whose SQL contains it are counted.
public sealed class BeforeReadAction(string table, string filter = "") : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private Func<Task>? _action;
    private int _skip;

    public void Arm(Func<Task> action, int skip = 0)
    {
        lock (_lock)
        {
            _action = action;
            _skip = skip;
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
            if (_action != null && command.CommandText.Contains($"FROM \"{table}\"", StringComparison.Ordinal)
                && command.CommandText.Contains(filter, StringComparison.Ordinal) && _skip-- <= 0)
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
