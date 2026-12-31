using SlideWorks.WebApi.Tests.Support.Storage;
using System.Data.Common;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly;

// Counts the SQL commands the app runs, so a test can assert "one indexed read" rather than argue it from the query shape.
// A fixture opts in by overriding ApiTestFixture.ConfigureTestServices to call AddTo, and reads Count (or Texts) around the
// request it measures, after Reset. Every command counts, reads and writes, sync or async. It is shared by the fixture's
// app, so a test that counts calls Reset first and runs nothing else against the app meanwhile. The app's background work
// (RoundDeadlines, as it starts and whenever its clock moves) counts as well: assert on RequestCount to leave it out, or on the
// Texts of the reads you mean.
public sealed class SqlCommandCounter : DbCommandInterceptor
{
    private readonly Lock _gate = new();
    private readonly List<string> _texts = [];
    // The path of the request each command ran in, for those that ran in one.
    private readonly List<string> _paths = [];

    public int Count
    {
        get
        {
            lock (_gate)
            {
                return _texts.Count;
            }
        }
    }

    // The commands run while an HTTP request was being answered. The app's background work has no request, so it isn't counted.
    public int RequestCount
    {
        get
        {
            lock (_gate)
            {
                return _paths.Count;
            }
        }
    }

    // The commands run while a request for this path was being answered. Leaves out what another request left running, such
    // as a hub connection's own work.
    public int RequestCountOf(string path)
    {
        lock (_gate)
        {
            return _paths.Count(ran => ran == path);
        }
    }

    // The text of each command run since Reset, in order.
    public IReadOnlyList<string> Texts
    {
        get
        {
            lock (_gate)
            {
                return [.. _texts];
            }
        }
    }

    public void AddTo(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(this));

    public void Reset()
    {
        lock (_gate)
        {
            _texts.Clear();
            _paths.Clear();
        }
    }

    public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
        => Counted(command, result);

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        => ValueTask.FromResult(Counted(command, result));

    public override InterceptionResult<int> NonQueryExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<int> result)
        => Counted(command, result);

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        => ValueTask.FromResult(Counted(command, result));

    public override InterceptionResult<object> ScalarExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<object> result)
        => Counted(command, result);

    public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<object> result, CancellationToken cancellationToken = default)
        => ValueTask.FromResult(Counted(command, result));

    private T Counted<T>(DbCommand command, T result)
    {
        // The accessor reads the request of the current call, whichever instance asks.
        var path = new HttpContextAccessor().HttpContext?.Request.Path.Value;
        lock (_gate)
        {
            _texts.Add(command.CommandText);
            if (path != null)
            {
                _paths.Add(path);
            }
        }
        return result;
    }
}
