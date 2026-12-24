using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// Runs a test's action before each SQL command of the app, to hold or fail a call at a chosen write.
public sealed class CommandHook : DbCommandInterceptor
{
    public Func<string, Task>? Before { get; set; }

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

    private Task RunAsync(DbCommand command) => Before?.Invoke(command.CommandText) ?? Task.CompletedTask;
}
