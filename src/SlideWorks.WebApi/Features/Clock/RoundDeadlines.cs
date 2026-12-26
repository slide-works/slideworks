using System.Collections.Concurrent;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Clock;

// Closes rounds when their time is up (C1). It asks every registered IRoundDeadlineSource to run what is due, then sleeps
// until the next deadline they name or Idle, whichever comes first; Changed wakes it early. Every instance runs one, so a
// source takes each due round under its own lock and reads it again there.
//
// The Idle delay starts before the turn's work, so a clock that moves during the work is not missed, and a clock that jumps
// ahead gives one turn, not one for each period it skipped. A deadline that is still past after its turn belongs to a round
// that failed to close: it waits for the next turn. A source that throws is logged and the others still run. On stop it
// waits for the turn in hand, then for what an IDrainedOnStop source left running, no longer than the host allows.
//
// One instance is RoundDeadlines, IRoundDeadlines and the hosted service, through the two seams.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IRoundDeadlines), Factory = typeof(Seam))]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class RoundDeadlines(IServiceScopeFactory scopes, TimeProvider time, ILogger<RoundDeadlines> logger) : IRoundDeadlines, IHostedService, IDisposable
{
    // How long after its deadline a round is closed, so the answers that arrived in time are committed first.
    public static readonly TimeSpan Grace = TimeSpan.FromMilliseconds(500);

    // The longest sleep: what another instance opens is seen within this.
    public static readonly TimeSpan Idle = TimeSpan.FromSeconds(2);

    // The sources seen so far that may have work to wait for on stop. They are singletons.
    private readonly ConcurrentDictionary<IDrainedOnStop, bool> _drained = new();

    private readonly CancellationTokenSource _stopping = new();
    private TaskCompletionSource _changed = NewSignal();
    private Task _loop = Task.CompletedTask;
    private int _disposed;

    public void Changed() => Volatile.Read(ref _changed).TrySetResult();

    public Task StartAsync(CancellationToken cancellationToken)
    {
        var stopping = _stopping.Token;
        _loop = Task.Run(() => RunAsync(stopping), CancellationToken.None);
        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        Dispose();
        // When the host stops waiting, what is still running ends on its own.
        await Task.WhenAny(EndAsync(), Task.Delay(Timeout.InfiniteTimeSpan, time, cancellationToken));
    }

    // Ends the loop. Safe to call twice, before StopAsync or after it.
    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0)
        {
            _stopping.Cancel();
            _stopping.Dispose();
        }
    }

    // The loop first, so that nothing new is started.
    private async Task EndAsync()
    {
        await _loop;
        await Task.WhenAll(_drained.Keys.Select(source => source.DrainAsync()));
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    private async Task RunAsync(CancellationToken stopping)
    {
        while (!stopping.IsCancellationRequested)
        {
            // Taken before the work, so a change committed while the work runs starts the next turn at once.
            var changed = NewSignal();
            Interlocked.Exchange(ref _changed, changed);
            using var sleep = CancellationTokenSource.CreateLinkedTokenSource(stopping);
            var idle = Task.Delay(Idle, time, sleep.Token);

            var next = await TurnAsync(stopping);

            var wakes = new List<Task> { changed.Task, idle };
            // A deadline further off than the idle sleep is looked up again by a later turn.
            if (next is { } at && at - time.GetUtcNow() is var wait && wait < Idle)
            {
                wakes.Add(Task.Delay(wait > TimeSpan.Zero ? wait : TimeSpan.Zero, time, sleep.Token));
            }
            await Task.WhenAny(wakes);
            // Drops the timers still waiting.
            await sleep.CancelAsync();
        }
    }

    // Runs what is due and returns the earliest deadline after it, or null when no source has one.
    private async Task<DateTimeOffset?> TurnAsync(CancellationToken stopping)
    {
        DateTimeOffset? next = null;
        try
        {
            var now = time.GetUtcNow();
            await using var scope = scopes.CreateAsyncScope();
            foreach (var source in scope.ServiceProvider.GetServices<IRoundDeadlineSource>())
            {
                if (stopping.IsCancellationRequested)
                {
                    break;
                }
                if (source is IDrainedOnStop drained)
                {
                    _drained.TryAdd(drained, true);
                }
                try
                {
                    await source.RunDueAsync(now);
                    if (await source.NextAsync() is { } due && due > now && (next is null || due < next))
                    {
                        next = due;
                    }
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "Closing the due rounds of {Source} failed", source.GetType().Name);
                }
            }
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "A turn of the round deadlines failed");
        }
        return next;
    }

    // Resolves IRoundDeadlines to the app's one instance.
    public sealed class Seam : IComponentFactory<IRoundDeadlines>
    {
        public IRoundDeadlines Build(IComponentResolver c) => c.Resolve<RoundDeadlines>();
    }

    // Resolves the hosted service to the same one.
    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<RoundDeadlines>();
    }
}
