using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Makes a two-writer race deterministic on both providers. Once armed it counts the database contexts that open a
// connection, and holds the first save that adds an entity matching the predicate until a second context has opened one: the
// second writer has then started and has read, and a lock (if any) is what keeps it from its save. With no lock both
// writers reach their save; with the lock the second waits and the first goes on. A second writer that never starts fails
// the held save after Gate.DefaultLimit instead of hanging.
public sealed class HoldFirstSaveUntilSecondWriter(Func<object, bool> held) : SaveChangesInterceptor, IDbConnectionInterceptor
{
    private readonly TaskCompletionSource _second = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _armed;
    private readonly HashSet<Guid> _contexts = [];
    private int _holding;

    public void Arm() => Interlocked.Exchange(ref _armed, 1);

    public ValueTask<InterceptionResult> ConnectionOpeningAsync(DbConnection connection, ConnectionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default)
    {
        if (Volatile.Read(ref _armed) == 1 && eventData.Context is { } context)
        {
            lock (_contexts)
            {
                _contexts.Add(context.ContextId.InstanceId);
                if (_contexts.Count >= 2)
                {
                    _second.TrySetResult();
                }
            }
        }
        return ValueTask.FromResult(result);
    }

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        var matches = eventData.Context?.ChangeTracker.Entries().Any(e => e.State == EntityState.Added && held(e.Entity)) == true;
        if (matches && Volatile.Read(ref _armed) == 1 && Interlocked.Exchange(ref _holding, 1) == 0
            && await Task.WhenAny(_second.Task, Task.Delay(Gate.DefaultLimit, cancellationToken)) != _second.Task)
        {
            throw new TimeoutException($"No second writer started within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
        }
        return result;
    }
}
