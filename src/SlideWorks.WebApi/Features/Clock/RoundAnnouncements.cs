namespace SlideWorks.WebApi.Features.Clock;

// Telling everyone that a round closed when its time ran out, and trying again while that fails (C1). The close is
// committed before the announcement, so its source no longer finds the round: without this nobody would be told, and a
// phone stays open until something else changes the deck. A deadline source owns one and does a turn's work through
// RunAsync, which is what keeps the order: every due round is closed before any is announced. announce must send the
// round's present state, so a repeat is harmless.
//
// An announcement can take as long as a lock or a store takes to give up, and must not hold back other rounds. So the
// announcements run side by side, at most one for each round, and a turn waits Wait for those it started, no longer. One
// still running carries on by itself. Attempts for one round start at least Between apart, however often the turns come.
// Between is counted from an attempt's start, after the service began its idle sleep, so it must stay below
// RoundDeadlines.Idle: otherwise the next idle turn comes too soon and the retry waits for the one after.
//
// The rounds still to be announced are kept in memory. A process that dies between the commit and the announcement is
// accepted: nobody is told until the deck next changes. Safe to use from several tasks at once.
public sealed class RoundAnnouncements(ILogger logger, TimeProvider time)
{
    public const int MAX_ATTEMPTS = 30;

    // How long a turn waits for the announcements it started.
    public static readonly TimeSpan Wait = TimeSpan.FromMilliseconds(250);

    // The shortest time from the start of one attempt for a round to the start of the next.
    public static readonly TimeSpan Between = TimeSpan.FromSeconds(1.5);

    private readonly Lock _gate = new();

    // The rounds still to be announced.
    private readonly Dictionary<Guid, PendingRound> _pending = [];

    // One turn of a source: closeDue closes every round that is due and returns the ids of those it closed, then they are
    // announced, with the rounds whose announcement failed before. closeDue deals with a round that fails to close itself,
    // so that the others are still returned; when it throws, the earlier rounds are still tried. A failed announcement is
    // logged and never thrown.
    public async Task RunAsync(Func<Task<IReadOnlyCollection<Guid>>> closeDue, Func<Guid, Task> announce)
    {
        IReadOnlyCollection<Guid> closed = [];
        try
        {
            closed = await closeDue();
        }
        finally
        {
            await AnnounceAsync(closed, announce);
        }
    }

    // Completes when no announcement is running, for a host that is stopping.
    public Task DrainAsync()
    {
        lock (_gate)
        {
            return Task.WhenAll(_pending.Values.Select(pending => pending.Running).OfType<Task>().ToList());
        }
    }

    private async Task AnnounceAsync(IReadOnlyCollection<Guid> closed, Func<Guid, Task> announce)
    {
        List<Guid> due;
        lock (_gate)
        {
            foreach (var roundId in closed)
            {
                if (_pending.TryGetValue(roundId, out var already))
                {
                    // What an attempt in hand sends may be the state before this close.
                    already.ClosedAgain();
                }
                else
                {
                    _pending.Add(roundId, new PendingRound());
                }
            }
            var now = time.GetUtcNow();
            due = [.. _pending.Where(p => p.Value.Running is null && p.Value.NotBefore <= now).Select(p => p.Key)];
        }
        if (due.Count == 0)
        {
            return;
        }
        using var waiting = new CancellationTokenSource();
        // Armed before the attempts start, so a clock that moves once one has started also ends the wait.
        var limit = Task.Delay(Wait, time, waiting.Token);
        var started = new List<Task>();
        lock (_gate)
        {
            foreach (var roundId in due)
            {
                // Another turn may have taken it since it was listed.
                if (_pending.TryGetValue(roundId, out var pending) && pending.Running is null)
                {
                    pending.NotBefore = time.GetUtcNow() + Between;
                    pending.Running = Task.Run(() => AttemptAsync(roundId, pending, announce));
                    started.Add(pending.Running);
                }
            }
        }
        await Task.WhenAny(Task.WhenAll(started), limit);
        await waiting.CancelAsync();
    }

    // One attempt. Never throws.
    private async Task AttemptAsync(Guid roundId, PendingRound pending, Func<Guid, Task> announce)
    {
        Exception? failure = null;
        try
        {
            await announce(roundId);
        }
        catch (Exception ex)
        {
            failure = ex;
        }
        int attempts;
        lock (_gate)
        {
            pending.Running = null;
            if (failure is null && !pending.Again)
            {
                _pending.Remove(roundId);
            }
            pending.Again = false;
            attempts = failure is null ? 0 : ++pending.Attempts;
            if (attempts >= MAX_ATTEMPTS)
            {
                _pending.Remove(roundId);
            }
        }
        if (attempts >= MAX_ATTEMPTS)
        {
            logger.LogError("Gave up announcing that round {RoundId} closed after {Attempts} attempts", roundId, attempts);
        }
        else if (failure is not null)
        {
            logger.LogError(failure, "Announcing that round {RoundId} closed failed, attempt {Attempts}", roundId, attempts);
        }
    }

    private sealed class PendingRound
    {
        // The attempts that failed.
        public int Attempts { get; set; }

        public DateTimeOffset NotBefore { get; set; } = DateTimeOffset.MinValue;

        // The attempt in hand.
        public Task? Running { get; set; }

        // The round closed again during the attempt in hand, so one more is owed.
        public bool Again { get; set; }

        public void ClosedAgain()
        {
            Attempts = 0;
            NotBefore = DateTimeOffset.MinValue;
            Again = Running is not null;
        }
    }
}
