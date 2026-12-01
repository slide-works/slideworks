using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Opens the race between one pod completing an image upload and another pod's sweep of the same expired row, on purpose, by
// holding two database commands (add one instance to every host, ConfigureAppDbContext, then Arm):
//  - the completing request, just after it has taken its upload token, until ReleaseCompletion, and
//  - the sweep, just before it deletes the image row, until ReleaseSweeper.
// Once WatchProgress has been called, Progressed turns true when the completing request writes the row's UploadedAt, which it
// can do only if nothing made it wait for the sweep. A request that is waiting (on the deck's write lock) never gets there; the
// test sees that on the database instead (see FilesAcrossInstancesTests). Every wait is bounded by Gate.DefaultLimit and fails
// with a TimeoutException.
public sealed class ImageSweepRaceGates : DbCommandInterceptor
{
    private readonly TaskCompletionSource _consumed = Signal();
    private readonly TaskCompletionSource _completionReleased = Signal();
    private readonly TaskCompletionSource _sweeperAtDelete = Signal();
    private readonly TaskCompletionSource _sweeperReleased = Signal();
    private volatile bool _progressed;
    private volatile bool _armed;
    private volatile bool _watching;

    public void Arm() => _armed = true;

    public void WatchProgress() => _watching = true;

    public Task ConsumedAsync() => BoundedAsync(_consumed.Task, "The completing request never took its token.");

    public Task SweeperAtDeleteAsync() => BoundedAsync(_sweeperAtDelete.Task, "The sweep never reached its delete of the image row.");

    public bool Progressed => _progressed;

    public void ReleaseCompletion() => _completionReleased.TrySetResult();

    public void ReleaseSweeper() => _sweeperReleased.TrySetResult();

    // For the test's teardown, so a test that fails part way never leaves a request held.
    public void ReleaseAll()
    {
        ReleaseCompletion();
        ReleaseSweeper();
    }

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        var sql = command.CommandText;
        if (_armed && sql.StartsWith("DELETE FROM \"DeckImages\"", StringComparison.Ordinal))
        {
            _sweeperAtDelete.TrySetResult();
            await BoundedAsync(_sweeperReleased.Task, "The held sweep was never released.");
        }
        else if (_watching && IsMarkingComplete(sql))
        {
            _progressed = true;
        }
        return result;
    }

    public override async ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        if (_armed && IsTakingToken(command.CommandText))
        {
            _consumed.TrySetResult();
            await BoundedAsync(_completionReleased.Task, "The held completion was never released.");
        }
        return result;
    }

    private static bool IsTakingToken(string sql) => sql.StartsWith("UPDATE \"DeckImages\"", StringComparison.Ordinal) && sql.Contains("\"UploadTokenHash\" = NULL", StringComparison.Ordinal);

    private static bool IsMarkingComplete(string sql) => sql.StartsWith("UPDATE \"DeckImages\"", StringComparison.Ordinal) && sql.Contains("\"UploadedAt\" =", StringComparison.Ordinal);

    private static TaskCompletionSource Signal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    private static async Task BoundedAsync(Task task, string failure)
    {
        if (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit)) != task)
        {
            throw new TimeoutException($"{failure} (waited {Gate.DefaultLimit.TotalSeconds:0.#} seconds)");
        }
    }
}
