using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// Runs a test's action before each SQL command of the app, to hold or fail a call at a chosen write.
public sealed class CommandHook : DbCommandInterceptor
{
    public Func<string, Task>? Before { get; set; }

    // Set from Before: the database refuses the command about to run, as a failing statement does.
    public bool Break { get; set; }

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        await RunAsync(command);
        return result;
    }

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        await RunAsync(command);
        return result;
    }

    private async Task RunAsync(DbCommand command)
    {
        if (Before is { } before)
        {
            await before(command.CommandText);
        }

        if (Break)
        {
            Break = false;
            command.CommandText = "SELECT 1/0";
        }
    }
}
