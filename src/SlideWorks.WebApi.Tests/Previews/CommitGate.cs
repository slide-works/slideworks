using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

// Holds the first commit after Arm, with everything the transaction has read and written still uncommitted.
public sealed class CommitGate(Gate gate) : DbTransactionInterceptor
{
    public const string KEY = "commit";

    public override async ValueTask<InterceptionResult> TransactionCommittingAsync(
        DbTransaction transaction,
        TransactionEventData eventData,
        InterceptionResult result,
        CancellationToken cancellationToken = default)
    {
        await gate.PassAsync(KEY);
        return result;
    }
}
