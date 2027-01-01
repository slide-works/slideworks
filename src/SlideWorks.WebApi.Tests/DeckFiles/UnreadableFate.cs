using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// Fails a commit before it reaches the database, and then the next transaction of the same context, as when the
// database goes away and nothing can say whether the rows were written.
public sealed class UnreadableFate : DbTransactionInterceptor
{
    private DbContext? _failed;

    public bool Armed { get; set; }

    public bool LookFailed { get; private set; }

    public override ValueTask<InterceptionResult> TransactionCommittingAsync(
        DbTransaction transaction, TransactionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default)
    {
        if (!Armed)
        {
            return ValueTask.FromResult(result);
        }

        Armed = false;
        _failed = eventData.Context;
        throw new IOException("The commit failed.");
    }

    public override ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(
        DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
    {
        if (_failed is null || eventData.Context != _failed)
        {
            return ValueTask.FromResult(result);
        }

        _failed = null;
        LookFailed = true;
        throw new IOException("The database could not be reached.");
    }
}
