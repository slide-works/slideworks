using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// Sits on the app's database reads of TranslationHostedModels (SW-1261), so a test can hold a reload at its read (Gate key
// "read", after SkipReads reads; or Gate key "read-done", once the rows are all read and before the caller swaps them in), make reads fail (Fail) or count them (Reads). Reads of other tables pass. Add it with AddTo; the app is shared by
// a fixture's tests, so a test that arms the gate or sets Fail undoes it in its own teardown.
public sealed class HostedModelReadHook : DbCommandInterceptor
{
    public const string READ = "read";
    public const string READ_DONE = "read-done";

    private int _reads;
    private volatile bool _fail;

    // A Gate holds one call once, so a test that arms it first puts in a new one (NewGate).
    public Gate Gate { get; private set; } = new();

    // How many of the first reads pass untouched, so the startup load is not the read a test holds.
    public int SkipReads { get; set; }

    public void NewGate() => Gate = new Gate();

    public int Reads => Volatile.Read(ref _reads);

    public bool Fail
    {
        get => _fail;
        set => _fail = value;
    }

    public void AddTo(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(this));

    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        if (!command.CommandText.Contains("TranslationHostedModels", StringComparison.Ordinal))
        {
            return result;
        }
        if (Interlocked.Increment(ref _reads) <= SkipReads)
        {
            return result;
        }
        if (_fail)
        {
            throw new InvalidOperationException("The hosted model read was made to fail.");
        }
        await Gate.PassAsync(READ);
        return result;
    }

    public override async ValueTask<InterceptionResult> DataReaderClosingAsync(
        DbCommand command, DataReaderClosingEventData eventData, InterceptionResult result)
    {
        if (command.CommandText.Contains("TranslationHostedModels", StringComparison.Ordinal))
        {
            await Gate.PassAsync(READ_DONE);
        }
        return result;
    }
}
