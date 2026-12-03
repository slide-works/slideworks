using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// Sits on the app's database transactions (SW-1261): Gate key "tx-start" holds the next call that opens a transaction just
// before it does, so a test can open a race window after a command's in-memory checks and before its first write. A Gate
// holds one call once, so a test that arms it first puts in a new one (NewGate). Add it with AddTo; the app is shared by a
// fixture's tests, so a test that arms the gate releases it in its own teardown.
public sealed class TransactionStartGate : DbTransactionInterceptor
{
    public const string START = "tx-start";

    public Gate Gate { get; private set; } = new();

    public void NewGate() => Gate = new Gate();

    public void AddTo(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(this));

    public override async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(
        DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
    {
        await Gate.PassAsync(START);
        return result;
    }
}
