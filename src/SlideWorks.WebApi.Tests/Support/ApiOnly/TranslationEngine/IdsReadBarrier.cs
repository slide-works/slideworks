using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// Sits on the add command's read of every stored Id (SW-1261 C4, the "taken" set), the read of TranslationHostedModels that
// asks for the Id column alone. Arm(parties) holds each of the first `parties` such reads, once its rows are read, until all of
// them have arrived, so two adds that both derive their Id from the same "taken" set are made to, not hoped for. A wait that
// never completes throws after Gate.DefaultLimit. Reads after those pass. HideIds makes every such read answer no rows, as a
// read that ran before another pod's insert would. Add it with AddTo; a test that arms or hides undoes it in its teardown.
public sealed class IdsReadBarrier : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private TaskCompletionSource _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _parties;
    private int _arrived;
    private volatile bool _hide;

    public bool HideIds
    {
        get => _hide;
        set => _hide = value;
    }

    public void Arm(int parties)
    {
        lock (_lock)
        {
            _parties = parties;
            _arrived = 0;
            _all = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public void Disarm()
    {
        _hide = false;
        Arm(0);
    }

    public void AddTo(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(this));

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        if (_hide && IsIdsRead(command))
        {
            command.CommandText += " LIMIT 0";
        }
        return ValueTask.FromResult(result);
    }

    public override async ValueTask<InterceptionResult> DataReaderClosingAsync(
        DbCommand command, DataReaderClosingEventData eventData, InterceptionResult result)
    {
        if (!IsIdsRead(command))
        {
            return result;
        }
        Task all;
        lock (_lock)
        {
            if (_parties == 0 || ++_arrived > _parties)
            {
                return result;
            }
            if (_arrived == _parties)
            {
                _all.TrySetResult();
            }
            all = _all.Task;
        }
        if (await Task.WhenAny(all, Task.Delay(Gate.DefaultLimit)) != all)
        {
            throw new TimeoutException("Not every add reached its read of the stored Ids.");
        }
        return result;
    }

    // SELECT "t"."Id" FROM "TranslationHostedModels" AS "t": no WHERE, and none of the other columns.
    private static bool IsIdsRead(DbCommand command)
        => command.CommandText.Contains("\"TranslationHostedModels\"", StringComparison.Ordinal)
           && !command.CommandText.Contains("WHERE", StringComparison.Ordinal)
           && !command.CommandText.Contains("DisplayName", StringComparison.Ordinal);
}
