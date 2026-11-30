using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Features.Live;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Holds the first two saves that insert AudienceJoin rows until both have arrived, so two pods have each read "no row yet"
// before either inserts. A third save, such as the retry after a unique violation, passes at once. A pod that never arrives
// fails the other after Gate.DefaultLimit instead of hanging.
public sealed class JoinRowBarrier : SaveChangesInterceptor
{
    private readonly TaskCompletionSource _both = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _arrived;

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        var inserts = eventData.Context?.ChangeTracker.Entries<AudienceJoin>().Any(e => e.State == EntityState.Added) == true;
        if (inserts && Interlocked.Increment(ref _arrived) <= 2)
        {
            if (_arrived == 2)
            {
                _both.TrySetResult();
            }
            await Bounded.AwaitAsync(_both.Task, "The second join row");
        }
        return result;
    }
}
