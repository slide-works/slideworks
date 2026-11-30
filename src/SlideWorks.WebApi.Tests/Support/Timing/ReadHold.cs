using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Holds each SELECT from one table after it has run, until two racers have run theirs. Both have then read the state from
// before either wrote, so a read-then-insert shows up as both inserting. Bounded by Gate.DefaultLimit: a racer that never
// arrives fails the held one with a TimeoutException. Add one instance to the host (ConfigureAppDbContext) and call Arm
// before the race; unarmed, every command passes straight through.
public sealed class ReadHold(string table) : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private TaskCompletionSource? _release;
    private int _arrived;

    public void Arm()
    {
        lock (_lock)
        {
            _arrived = 0;
            _release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }

    public void Disarm()
    {
        lock (_lock)
        {
            _release?.TrySetResult();
            _release = null;
        }
    }

    // How many reads were held (or passed the hold) since Arm.
    public int Arrived
    {
        get
        {
            lock (_lock)
            {
                return _arrived;
            }
        }
    }

    public override async ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        Task? hold = null;
        lock (_lock)
        {
            if (_release is { } release && command.CommandText.Contains($"FROM \"{table}\"", StringComparison.Ordinal))
            {
                if (++_arrived >= 2)
                {
                    release.TrySetResult();
                }
                hold = release.Task;
            }
        }
        if (hold != null)
        {
            var bound = Task.Delay(Gate.DefaultLimit, cancellationToken);
            if (await Task.WhenAny(hold, bound) == bound)
            {
                throw new TimeoutException($"The held {table} read was not released within {Gate.DefaultLimit.TotalSeconds:0.#} seconds: the second racer never arrived.");
            }
        }
        return result;
    }
}
