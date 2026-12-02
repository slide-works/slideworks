using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Holds the first save that inserts a person until a second one has reached the same point, so two pods that both looked for
// the person and found nothing are both about to insert it. The rendezvous is bounded by Gate.DefaultLimit: a pod that never
// gets there fails the wait with a TimeoutException instead of hanging the run.
public sealed class UserInsertRendezvous : SaveChangesInterceptor
{
    private readonly TaskCompletionSource _both = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _arrived;

    public bool BothArrived => _both.Task.IsCompletedSuccessfully;

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        var inserts = eventData.Context?.ChangeTracker.Entries<User>().Any(e => e.State == EntityState.Added) == true;
        if (inserts && Interlocked.Increment(ref _arrived) <= 2)
        {
            if (_arrived == 2)
            {
                _both.TrySetResult();
            }
            if (await Task.WhenAny(_both.Task, Task.Delay(Gate.DefaultLimit, cancellationToken)) != _both.Task)
            {
                throw new TimeoutException("The second pod never reached the insert of the person.");
            }
        }
        return result;
    }
}
