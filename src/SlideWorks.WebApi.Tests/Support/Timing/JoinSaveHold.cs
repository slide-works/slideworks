using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Features.Live;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Holds the next save that inserts AudienceJoin rows, before anything is written, until the test releases it or fails it.
// Every other save passes. Release or Fail in the test's teardown too, so a test that fails part way leaves nothing held.
public sealed class JoinSaveHold : SaveChangesInterceptor
{
    private readonly Lock _lock = new();
    private TaskCompletionSource _entered = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private bool _armed;

    public void Arm()
    {
        lock (_lock)
        {
            _armed = true;
            _entered = new(TaskCreationOptions.RunContinuationsAsynchronously);
            _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public Task EnteredAsync() => Bounded.AwaitAsync(_entered.Task, "The join row save");

    public void Release() => _release.TrySetResult();

    public void Fail() => _release.TrySetException(new InvalidOperationException("The test failed this save"));

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Task? hold = null;
        lock (_lock)
        {
            if (_armed && eventData.Context?.ChangeTracker.Entries<AudienceJoin>().Any(e => e.State == EntityState.Added) == true)
            {
                _armed = false;
                _entered.TrySetResult();
                hold = _release.Task;
            }
        }
        if (hold != null)
        {
            await Bounded.AwaitAsync(hold, "The release of the held join row save");
        }
        return result;
    }
}
