using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// Holds each UPDATE of one table after it has run and before its transaction commits, until both racers have run theirs
// or `otherwise` completes (the second racer queued on the write lock or the write transaction instead). The statements
// have then both read the state from before either commit, so a missing lock shows up as both succeeding. Bounded by
// Gate.DefaultLimit: a racer that never arrives fails the held one with a TimeoutException. Add one instance to the host
// (ConfigureAppDbContext) and call Arm before the race; unarmed, every command passes straight through.
public sealed class UpdateHold(string table) : DbCommandInterceptor
{
    private readonly Lock _lock = new();
    private TaskCompletionSource? _release;
    private Task _otherwise = Task.CompletedTask;
    private int _arrived;

    public void Arm(Task otherwise)
    {
        lock (_lock)
        {
            _arrived = 0;
            _otherwise = otherwise;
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

    public override async ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        Task? hold = null;
        lock (_lock)
        {
            if (_release is { } release && command.CommandText.Contains($"UPDATE \"{table}\"", StringComparison.Ordinal))
            {
                if (++_arrived >= 2)
                {
                    release.TrySetResult();
                }
                hold = Task.WhenAny(release.Task, _otherwise);
            }
        }
        if (hold != null)
        {
            var bound = Task.Delay(Gate.DefaultLimit, cancellationToken);
            if (await Task.WhenAny(hold, bound) == bound)
            {
                throw new TimeoutException($"The held {table} update was not released within {Gate.DefaultLimit.TotalSeconds:0.#} seconds.");
            }
        }
        return result;
    }
}
