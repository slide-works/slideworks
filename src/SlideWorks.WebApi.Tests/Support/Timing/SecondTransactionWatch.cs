using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Tells a test when a second transaction begins: SecondStarted completes as the second one is about to start, before it
// blocks. On SQLite that is the only way to see the second writer queue behind the first (BEGIN IMMEDIATE waits for the
// write lock). Add one instance to the host (ConfigureAppDbContext) and call Reset() before the race starts.
public sealed class SecondTransactionWatch : DbTransactionInterceptor
{
    private readonly Lock _lock = new();
    private int _starts;
    private TaskCompletionSource _second = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task SecondStarted
    {
        get
        {
            lock (_lock)
            {
                return _second.Task;
            }
        }
    }

    public void Reset()
    {
        lock (_lock)
        {
            _starts = 0;
            _second = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public override InterceptionResult<DbTransaction> TransactionStarting(DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result)
    {
        Started();
        return result;
    }

    public override ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
    {
        Started();
        return ValueTask.FromResult(result);
    }

    private void Started()
    {
        lock (_lock)
        {
            if (++_starts >= 2)
            {
                _second.TrySetResult();
            }
        }
    }
}
