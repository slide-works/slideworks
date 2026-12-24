using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// Throws once a commit has reached the database, as when its acknowledgement is lost.
public sealed class LostCommit : DbTransactionInterceptor
{
    public bool Armed { get; set; }

    public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        if (!Armed)
        {
            return Task.CompletedTask;
        }

        Armed = false;
        throw new IOException("The commit's acknowledgement was lost.");
    }
}
