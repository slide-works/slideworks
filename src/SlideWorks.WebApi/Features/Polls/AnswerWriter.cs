using System.Threading.Channels;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Polls;

// Writes answers in groups (D16): every answer goes on one in-memory queue, and a single loop commits whatever is queued, up
// to MAX_GROUP answers, in one transaction. It starts the next group as soon as one commits, so an answer waits at most for
// the commit in flight, and under a burst the queue fills while a commit runs and the groups grow with the load.
//
// Inside each transaction (SQLite's BEGIN IMMEDIATE, Postgres's poll-round lock, so no other write to the round runs beside it) the round is read again: an answer to
// a round that is closed, or not opened, by then is Closed and nothing of it is written. Closing a round is one write
// transaction too, so an answer is either in the round's Final or refused. The revision is checked again there as well, in
// queue order, so two answers from one guest in one group can't both replace the same revision: the second is Stale. An
// answer is replaced, revision + 1, never deleted. An answer that carries the time its request arrived is Late, and not
// written, when that is after its round's ClosesAt (SW-11 C1); when the group commits doesn't matter. Every kind of round goes through it the same way (SW-9 Q3): it is
// IRoundAnswerWriter, which IPollAnswers calls for a slide poll and SW-9's asking and voting seams call for a Q&A round.
//
// A quiz round (SW-11 C8) differs in that an answer is never replaced, whatever revision is expected: a guest who has one
// gets it back as it was written, even once the round is closed or the time has run out, so a repeat hears what the first
// send heard. Its first answer is written with ElapsedMs, from the round's opening to the request's arrival, 0 to the limit;
// one that arrived before the opening is Stale. One that arrived while the round was open and is committed only after the
// close is Late, so that its phone isn't told that no answer was sent. A close keeps that rare by waiting first for the
// answers noted here (IReceivedAnswers).
//
// Tallies are counted from the database when read (D18), so nothing is loaded before the write. After the commit: IPollTallies.ApplyAsync
// once per written answer, in order, then each waiter gets its result. A group that fails to commit fails every waiter in it, and nothing of it is applied. Disposing the writer
// (the host shutting down) stops the loop and fails whatever is still queued, so no waiter hangs.
//
// One instance is AnswerWriter (SW-6's writer tests queue on it directly), IRoundAnswerWriter and IRoundValuesWriter,
// through Seam and ValuesSeam: plain registrations would make several writers, each with its own queue and loop.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IRoundAnswerWriter), Factory = typeof(Seam))]
[RegisterSingleton(For = typeof(IRoundValuesWriter), Factory = typeof(ValuesSeam))]
[RegisterSingleton(For = typeof(IReceivedAnswers), Factory = typeof(ReceivedSeam))]
public sealed class AnswerWriter : IRoundAnswerWriter, IRoundValuesWriter, IReceivedAnswers, IDisposable
{
    public const int MAX_GROUP = 200;

    private readonly IServiceScopeFactory _scopes;
    private readonly IPollTallies _tallies;
    private readonly TimeProvider _clock;
    private readonly ILogger<AnswerWriter> _log;
    // Unbounded: every queued answer is a request already waiting on it, from a guest on the roster within its 30 a minute,
    // so the queue is bounded by the room; a bound would only turn a burst into refusals.
    private readonly Channel<Queued> _queue = Channel.CreateUnbounded<Queued>(new UnboundedChannelOptions { SingleReader = true });
    private readonly CancellationTokenSource _stopping = new();
    private readonly Lock _gate = new();
    // By round, the answers noted as received; a round with none has no entry.
    private readonly Dictionary<Guid, HashSet<Received>> _received = [];

    public AnswerWriter(IServiceScopeFactory scopes, IPollTallies tallies, TimeProvider clock, ILogger<AnswerWriter> log)
    {
        _scopes = scopes;
        _tallies = tallies;
        _clock = clock;
        _log = log;
        // The loop runs for the writer's life and ends itself once stopped, failing its waiters; nothing awaits it.
        _ = Task.Run(() => RunAsync(_stopping.Token), CancellationToken.None);
    }

    // Queues the guest's answer to the round, its picks sorted ascending, and completes once its group has committed: Written
    // with the answer as written (its picks and new revision), Closed when the round was not open at commit time, or Stale when the guest's revision
    // was no longer expectedRevision. Throws what the group's commit threw when it failed.
    public Task<RoundWrite> ReplaceAsync(PollRoundRef round, string guestId, IReadOnlyList<int> picks, int expectedRevision, string? text = null, DateTimeOffset? arrived = null)
    {
        // A quiz's points come from when the answer arrived, so it can't be written without it.
        if (round.Kind == PollKind.Quiz && arrived is null)
        {
            throw new ArgumentNullException(nameof(arrived), "A quiz answer needs the time it arrived.");
        }
        return Queue(new Queued(round, Guid.Parse(round.RoundId), guestId, expectedRevision, [.. picks.Order()], text, null, arrived));
    }

    public Task<RoundWrite> ReplaceValuesAsync(PollRoundRef round, string guestId, IReadOnlyList<int> values, int expectedRevision, DateTimeOffset? arrived = null)
        => Queue(new Queued(round, Guid.Parse(round.RoundId), guestId, expectedRevision, [], null, [.. values], arrived));

    // Whether a request that arrived then was too late for the round's limit: after ClosesAt, on a round that is still open
    // or was not closed before its time ran out. A round closed early by hand did not run out.
    public static bool RanOut(DateTimeOffset? closesAt, DateTimeOffset? closedAt, DateTimeOffset arrived)
        => closesAt is { } end && arrived > end && (closedAt is null || closedAt >= end);

    // Whether a quiz answer that arrived then was received while the round still took answers, and the round has closed since.
    public static bool MissedTheClose(DateTimeOffset? openedAt, DateTimeOffset? closedAt, DateTimeOffset arrived)
        => openedAt is { } opened && closedAt is { } closed && arrived >= opened && arrived < closed;

    public IDisposable Receive(Guid roundId)
    {
        var received = new Received(this, roundId);
        lock (_gate)
        {
            if (!_received.TryGetValue(roundId, out var round))
            {
                _received[roundId] = round = [];
            }
            round.Add(received);
        }
        return received;
    }

    public async Task WhenStoredAsync(Guid roundId, TimeSpan limit)
    {
        Task[] waiting;
        lock (_gate)
        {
            waiting = _received.TryGetValue(roundId, out var round) ? [.. round.Select(r => r.Done)] : [];
        }
        if (waiting.Length > 0)
        {
            await Task.WhenAny(Task.WhenAll(waiting), Task.Delay(limit, _clock, CancellationToken.None));
        }
    }

    private void Forget(Guid roundId, Received received)
    {
        lock (_gate)
        {
            if (_received.TryGetValue(roundId, out var round) && round.Remove(received) && round.Count == 0)
            {
                _received.Remove(roundId);
            }
        }
    }

    private Task<RoundWrite> Queue(Queued queued)
    {
        if (!_queue.Writer.TryWrite(queued))
        {
            throw new ObjectDisposedException(nameof(AnswerWriter), "The answer writer has stopped.");
        }
        return queued.Done.Task;
    }

    // SW-6's form of ReplaceAsync, which its writer tests call: the answer as written, or null when it was Stale or Closed.
    // TODO: only SW-6's writer tests call this; it goes when they move to ReplaceAsync.
    public async Task<MyAnswer?> WriteAsync(PollRoundRef round, string guestId, int expectedRevision, IReadOnlyList<int> picks)
        => await ReplaceAsync(round, guestId, picks, expectedRevision) is RoundWrite.Written written
            ? new MyAnswer(written.Picks, written.Revision)
            : null;

    // Stops taking answers and cancels the loop, which fails the group it holds and everything still queued, then ends. It
    // doesn't wait for the loop: a commit in flight is cancelled, and its waiters fail too.
    public void Dispose()
    {
        if (!_queue.Writer.TryComplete())
        {
            return;
        }
        _stopping.Cancel();
        _stopping.Dispose();
    }

    private async Task RunAsync(CancellationToken stopping)
    {
        var group = new List<Queued>(MAX_GROUP);
        try
        {
            while (await _queue.Reader.WaitToReadAsync(stopping))
            {
                while (group.Count < MAX_GROUP && _queue.Reader.TryRead(out var next))
                {
                    group.Add(next);
                }
                await CommitAsync(group, stopping);
                group.Clear();
            }
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
            // Stopping: the waiters still held are failed below.
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "The answer writer's loop stopped");
        }
        var stopped = new ObjectDisposedException(nameof(AnswerWriter), "The answer writer has stopped.");
        foreach (var queued in group)
        {
            queued.Done.TrySetException(stopped);
        }
        _queue.Writer.TryComplete();
        FailQueued(stopped);
    }

    private void FailQueued(Exception reason)
    {
        while (_queue.Reader.TryRead(out var queued))
        {
            queued.Done.TrySetException(reason);
        }
    }

    // Commits one group. Never throws: a failed commit fails the group's waiters.
    private async Task CommitAsync(List<Queued> group, CancellationToken stopping)
    {
        List<Written> written;
        List<Kept> kept;
        HashSet<Guid> open;
        HashSet<Queued> late;
        try
        {
            (written, kept, open, late) = await WriteGroupAsync(group, stopping);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "An answer group of {Count} failed to commit", group.Count);
            foreach (var queued in group)
            {
                queued.Done.TrySetException(ex);
            }
            return;
        }
        foreach (var write in written)
        {
            try
            {
                // Its Changed handlers only mark the deck dirty (the pump publishes on its own timer), so this can't stall the
                // loop on a publish.
                await _tallies.ApplyAsync(write.Queued.Round, write.OldPicks, write.Answer.Picks, write.HadText, !string.IsNullOrEmpty(write.Queued.Text));
            }
            catch (Exception ex)
            {
                // The answer is committed, so it is the guest's answer whatever the tally does; the tally rebuilds from the
                // rows after a restart.
                _log.LogError(ex, "The tally of round {RoundId} did not take an answer that committed", write.Queued.Round.RoundId);
            }
        }
        foreach (var write in written)
        {
            write.Queued.Done.TrySetResult(write.Answer);
        }
        foreach (var keep in kept)
        {
            keep.Queued.Done.TrySetResult(keep.Answer);
        }
        foreach (var queued in late)
        {
            queued.Done.TrySetResult(new RoundWrite.Late());
        }
        foreach (var queued in group)
        {
            // Every answer not written was refused at commit time: its round wasn't open, or its revision had moved on.
            queued.Done.TrySetResult(open.Contains(queued.RoundId) ? new RoundWrite.Stale() : new RoundWrite.Closed());
        }
    }

    // The answers written, the quiz answers already there, the group's rounds that were open inside the transaction, and
    // the answers that came too late.
    private async Task<(List<Written> Written, List<Kept> Kept, HashSet<Guid> Open, HashSet<Queued> Late)> WriteGroupAsync(List<Queued> group, CancellationToken stopping)
    {
        await using var scope = _scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(stopping);

        var roundIds = group.Select(q => q.RoundId).Distinct().ToList();
        // Invariant: lock order is poll:<deck id> first (ordinal deck order), then the rounds, so a batch across decks cannot
        // deadlock with a presenter's open or close, which takes its deck first.
        foreach (var deckId in group.Select(q => q.Round.DeckId).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
        {
            await db.LockAsync(Polls.DeckLock(deckId), stopping);
        }
        // Invariant: one answer writer per round at a time, and never beside a close. Taken in round id order, so two
        // writers with overlapping rounds cannot deadlock. Under the lock the reads below see every committed answer, so a
        // second writer inserting the same guest sees the first's row and gets Stale (revision moved), not a PK_PollAnswers
        // violation that would fail its whole batch; and ClosedAt is read after any close that held the lock committed.
        foreach (var roundId in roundIds.Order())
        {
            await db.LockAsync(Polls.RoundLock(roundId), stopping);
        }
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => roundIds.Contains(r.Id))
            .Select(r => new { r.Id, r.OpenedAt, r.ClosedAt, r.ClosesAt, r.LimitMs })
            .ToDictionaryAsync(r => r.Id, stopping);
        var open = rounds.Values.Where(r => r.OpenedAt != null && r.ClosedAt == null).Select(r => r.Id).ToHashSet();
        var late = group.Where(q => q.Arrived is { } arrived && rounds.TryGetValue(q.RoundId, out var r)
            && (RanOut(r.ClosesAt, r.ClosedAt, arrived) || (q.Round.Kind == PollKind.Quiz && MissedTheClose(r.OpenedAt, r.ClosedAt, arrived)))).ToHashSet();
        // A quiz's stored answer is read even when its round has closed, to hand it back.
        var read = open.Union(group.Where(q => q.Round.Kind == PollKind.Quiz).Select(q => q.RoundId)).ToList();
        var guestIds = group.Where(q => read.Contains(q.RoundId)).Select(q => q.GuestId).Distinct().ToList();
        var current = await db.PollAnswers
            .Where(a => read.Contains(a.RoundId) && guestIds.Contains(a.GuestId))
            .ToDictionaryAsync(a => (a.RoundId, a.GuestId), stopping);

        var now = _clock.GetUtcNow();
        var written = new List<Written>();
        var kept = new List<Kept>();
        foreach (var queued in group)
        {
            var key = (queued.RoundId, queued.GuestId);
            var answer = current.GetValueOrDefault(key);
            var quiz = queued.Round.Kind == PollKind.Quiz;
            if (quiz && answer is not null)
            {
                kept.Add(new Kept(queued, new RoundWrite.Written([.. answer.Picks], answer.Revision, answer.Text, answer.ElapsedMs)));
                continue;
            }
            if (!open.Contains(queued.RoundId) || late.Contains(queued) || (answer?.Revision ?? 0) != queued.ExpectedRevision)
            {
                continue;
            }
            int? elapsedMs = null;
            if (quiz)
            {
                var round = rounds[queued.RoundId];
                var elapsed = queued.Arrived!.Value - round.OpenedAt!.Value;
                if (elapsed < TimeSpan.Zero)
                {
                    continue;
                }
                elapsedMs = (int)Math.Min(elapsed.TotalMilliseconds, round.LimitMs!.Value);
            }
            IReadOnlyList<int> oldPicks = answer is null ? [] : [.. answer.Picks];
            var hadText = !string.IsNullOrEmpty(answer?.Text);
            if (answer is null)
            {
                answer = new PollAnswer { RoundId = queued.RoundId, GuestId = queued.GuestId, Picks = [.. queued.Picks], Text = queued.Text, Values = queued.Values, Revision = 1, ElapsedMs = elapsedMs, UpdatedAt = now };
                db.PollAnswers.Add(answer);
                current[key] = answer;
            }
            else
            {
                answer.Picks = [.. queued.Picks];
                answer.Text = queued.Text;
                answer.Values = queued.Values;
                answer.Revision++;
                answer.UpdatedAt = now;
            }
            written.Add(new Written(queued, oldPicks, hadText, new RoundWrite.Written(queued.Picks, answer.Revision, queued.Text, elapsedMs)));
        }
        if (written.Count > 0)
        {
            await db.SaveChangesAsync(stopping);
        }
        await transaction.CommitAsync(stopping);
        return (written, kept, open, late);
    }

    private sealed record Queued(PollRoundRef Round, Guid RoundId, string GuestId, int ExpectedRevision, IReadOnlyList<int> Picks, string? Text, IReadOnlyList<int>? Values, DateTimeOffset? Arrived)
    {
        public TaskCompletionSource<RoundWrite> Done { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    private sealed record Written(Queued Queued, IReadOnlyList<int> OldPicks, bool HadText, RoundWrite.Written Answer);

    private sealed record Kept(Queued Queued, RoundWrite.Written Answer);

    private sealed class Received(AnswerWriter writer, Guid roundId) : IDisposable
    {
        private readonly TaskCompletionSource _done = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task Done => _done.Task;

        public void Dispose()
        {
            writer.Forget(roundId, this);
            _done.TrySetResult();
        }
    }

    // Resolves IRoundAnswerWriter to the app's one AnswerWriter.
    public sealed class Seam : IComponentFactory<IRoundAnswerWriter>
    {
        public IRoundAnswerWriter Build(IComponentResolver c) => c.Resolve<AnswerWriter>();
    }

    // Resolves IReceivedAnswers to the same one.
    public sealed class ReceivedSeam : IComponentFactory<IReceivedAnswers>
    {
        public IReceivedAnswers Build(IComponentResolver c) => c.Resolve<AnswerWriter>();
    }

    // Resolves IRoundValuesWriter to the same one.
    public sealed class ValuesSeam : IComponentFactory<IRoundValuesWriter>
    {
        public IRoundValuesWriter Build(IComponentResolver c) => c.Resolve<AnswerWriter>();
    }
}
