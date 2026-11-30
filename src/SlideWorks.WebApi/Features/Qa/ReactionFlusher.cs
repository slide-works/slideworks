using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Qa.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Qa;

// The reaction taps not yet written, per session (Q7, D19), and their writes: totals per session, slide and emoji added to
// ReactionTotal, and a ReactionGuest row for each guest who tapped, where the session has none for it yet. Never a row per
// tap.
//
// Pending taps live in the live store, where every pod sees them: reactions:<session id>:counts (hash, field
// <slide id>:<emoji>), reactions:<session id>:guests (set) and the session in reactions:sessions. A tap on any pod lands
// there. Each pod that took a tap writes the session Interval after its first unwritten tap there, and EndSessionAsync writes
// it at the session's end; a write is the same on every pod. It takes the lock reactions:<session id>, drains the counts
// (atomic: a tap lands in this drain or the next), adds them to the database with atomic increments, and releases the lock
// only then. TotalsAsync takes the same lock and adds the pending counts to the stored ones, so a total never falls in the gap
// between a drain and its commit, and never counts a tap twice.
//
// A drain is not a transaction with the database: each total is its own atomic statement (an increment, or an insert that
// meets a concurrent insert and increments instead), so a write that fails part-way puts back exactly the totals not yet
// applied. A guest already recorded (PK_ReactionGuests, written by another pod's flush) counts as written. A timed write that
// fails is logged and retried at the next interval; one at a session's end that fails in the database is logged and its taps
// stay in the store until it expires, so a presenter can always end. A pod that dies loses nothing another pod's flush or the
// session's end then drains. Only Reactions calls it. Guest ids are written, never logged.
[RegisterSingleton]
public sealed class ReactionFlusher(
    IServiceScopeFactory scopes,
    ILiveStore store,
    ILiveLocks locks,
    IPodSignals signals,
    TimeProvider time,
    ILogger<ReactionFlusher> logger) : IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);

    private readonly Lock _gate = new();
    private readonly Dictionary<Guid, ITimer> _timers = [];
    private readonly HashSet<Task> _timed = [];
    private bool _stopped;

    // A tap counted against a slide of a live session. The first unwritten tap of a session on this pod starts its timer.
    public async Task AddAsync(Guid sessionId, Guid slideId, ReactionEmoji emoji, string guestId)
    {
        await store.HashIncrementAsync(LiveKeys.Reactions(sessionId.ToString(), "counts"), FieldOf(slideId, emoji), 1, LiveKeys.AreaTtl);
        await store.SetAddAsync(LiveKeys.Reactions(sessionId.ToString(), "guests"), guestId, LiveKeys.AreaTtl);
        await store.SetAddAsync(LiveKeys.REACTION_SESSIONS, sessionId.ToString(), LiveKeys.AreaTtl);
        Arm(sessionId);
    }

    // The session's totals per emoji: what is stored plus what is still pending, read under the session's lock.
    public async Task<ReactionCounts> TotalsAsync(Guid sessionId)
    {
        // A write this pod's timer has started is waited for first, so a read after the timer fired sees its result.
        Task[] running;
        lock (_gate)
        {
            running = [.. _timed];
        }
        await Task.WhenAll(running);
        await using (await locks.AcquireAsync(LiveKeys.ReactionsLock(sessionId.ToString())))
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var stored = await db.ReactionTotals.AsNoTracking()
                .Where(t => t.SessionId == sessionId)
                .GroupBy(t => t.Emoji)
                .Select(g => new { Emoji = g.Key, Count = g.Sum(t => t.Count) })
                .ToListAsync();
            var counts = new int[Enum.GetValues<ReactionEmoji>().Length];
            foreach (var total in stored)
            {
                counts[(int)total.Emoji] += total.Count;
            }
            foreach (var (field, count) in await store.HashGetAllAsync(LiveKeys.Reactions(sessionId.ToString(), "counts")))
            {
                counts[(int)EmojiOf(field)] += (int)count;
            }
            return CountsOf(counts);
        }
    }

    // Writes what is pending for the session and forgets it. Idempotent. A failed write is logged, not thrown; an
    // unreachable store throws LiveUnavailableException, as every live call does.
    public async Task EndSessionAsync(Guid sessionId)
    {
        Disarm(sessionId);
        try
        {
            await FlushAsync(sessionId);
        }
        catch (Exception e) when (e is not LiveUnavailableException)
        {
            logger.LogError(e, "Writing the reactions of session {SessionId} at its end failed; its taps stay pending", sessionId);
            return;
        }
        await store.SetRemoveAsync(LiveKeys.REACTION_SESSIONS, sessionId.ToString());
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _stopped = true;
            foreach (var timer in _timers.Values)
            {
                timer.Dispose();
            }
            _timers.Clear();
        }
    }

    // A ReactionCounts from counts indexed by ReactionEmoji.
    public static ReactionCounts CountsOf(IReadOnlyList<int> counts)
        => new(
            counts[(int)ReactionEmoji.ThumbsUp],
            counts[(int)ReactionEmoji.Heart],
            counts[(int)ReactionEmoji.Laugh],
            counts[(int)ReactionEmoji.Wow],
            counts[(int)ReactionEmoji.Clap]);

    private static string FieldOf(Guid slideId, ReactionEmoji emoji) => $"{slideId}:{emoji}";

    private static Guid SlideOf(string field) => Guid.Parse(field[..field.IndexOf(':', StringComparison.Ordinal)]);

    private static ReactionEmoji EmojiOf(string field) => Enum.Parse<ReactionEmoji>(field[(field.IndexOf(':', StringComparison.Ordinal) + 1)..]);

    private void Arm(Guid sessionId)
    {
        lock (_gate)
        {
            if (_stopped || _timers.ContainsKey(sessionId))
            {
                return;
            }
            _timers[sessionId] = time.CreateTimer(state => OnTick((Guid)state!), sessionId, Interval, Timeout.InfiniteTimeSpan);
        }
    }

    private void Disarm(Guid sessionId)
    {
        lock (_gate)
        {
            if (_timers.Remove(sessionId, out var timer))
            {
                timer.Dispose();
            }
        }
    }

    // This pod's timer for the session is due. Runs on the timer, so nothing the write throws may escape: a failed write is
    // logged and tried again an interval later.
    private void OnTick(Guid sessionId)
    {
        Disarm(sessionId);
        var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            _timed.Add(done.Task);
        }
        _ = FlushTimedAsync(sessionId, done);
    }

    private async Task FlushTimedAsync(Guid sessionId, TaskCompletionSource done)
    {
        try
        {
            await FlushAsync(sessionId);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Writing the reactions of session {SessionId} failed; it is tried again in {Interval}", sessionId, Interval);
            Arm(sessionId);
        }
        finally
        {
            lock (_gate)
            {
                _timed.Remove(done.Task);
            }
            done.SetResult();
        }
    }

    // Under the session's lock: drain the pending counts, write them and the guests, and signal. Lease released on every path.
    private async Task FlushAsync(Guid sessionId)
    {
        var id = sessionId.ToString();
        var wrote = false;
        await using (await locks.AcquireAsync(LiveKeys.ReactionsLock(id)))
        {
            // A pod that dies between this drain and the commit loses these taps: at most one flush interval of ephemeral counts,
            // accepted (Feature decision D28). Orphaned taps are not recovered here.
            var counts = await store.HashDrainAsync(LiveKeys.Reactions(id, "counts"));
            var guests = await store.SetMembersAsync(LiveKeys.Reactions(id, "guests"));
            if (counts.Count == 0 && guests.Count == 0)
            {
                return;
            }
            await WriteAsync(sessionId, counts, guests);
            wrote = true;
        }
        if (wrote)
        {
            await SignalAsync(sessionId);
        }
    }

    // The signal is told after the write is committed: a failure to tell is logged and does not undo or fail the flush.
    private async Task SignalAsync(Guid sessionId)
    {
        try
        {
            await signals.PublishAsync(new ReactionsFlushed(sessionId));
        }
        catch (LiveUnavailableException e)
        {
            logger.LogWarning(e, "Telling the pods that session {SessionId}'s reactions were written failed", sessionId);
        }
    }

    // Adds each drained total, then records each guest, then takes the written guests out of the pending set. A session that
    // is gone (deleted with its deck) has nothing to write under. A total that fails goes back, with those after it.
    private async Task WriteAsync(Guid sessionId, IReadOnlyDictionary<string, long> counts, IReadOnlyList<string> guests)
    {
        if (!await SessionExistsAsync(sessionId))
        {
            logger.LogWarning("Session {SessionId} is gone; {Taps} unwritten reaction taps are dropped", sessionId, counts.Values.Sum());
            await store.DeleteAsync(LiveKeys.Reactions(sessionId.ToString(), "guests"));
            return;
        }
        var pending = counts.ToList();
        for (var i = 0; i < pending.Count; i++)
        {
            try
            {
                await AddTotalAsync(sessionId, SlideOf(pending[i].Key), EmojiOf(pending[i].Key), (int)pending[i].Value);
            }
            catch
            {
                await PutBackAsync(sessionId, pending.Skip(i));
                throw;
            }
        }
        foreach (var guest in guests)
        {
            await AddGuestAsync(sessionId, guest);
            await store.SetRemoveAsync(LiveKeys.Reactions(sessionId.ToString(), "guests"), guest);
        }
    }

    // Puts totals back so the next write has them. If the store fails as well they are lost, and that is logged.
    private async Task PutBackAsync(Guid sessionId, IEnumerable<KeyValuePair<string, long>> totals)
    {
        var list = totals.ToList();
        try
        {
            foreach (var (field, count) in list)
            {
                await store.HashIncrementAsync(LiveKeys.Reactions(sessionId.ToString(), "counts"), field, count, LiveKeys.AreaTtl);
            }
        }
        catch (Exception e)
        {
            logger.LogError(e, "Putting back the reactions of session {SessionId} failed; {Taps} taps are dropped", sessionId, list.Sum(t => t.Value));
        }
    }

    private async Task<bool> SessionExistsAsync(Guid sessionId)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().AudienceSessions.AnyAsync(s => s.Id == sessionId);
    }

    // One atomic statement: Count = Count + n. With no row yet, an insert; if another pod's insert wins that race, the
    // clash on PK_ReactionTotals is answered by the increment.
    private async Task AddTotalAsync(Guid sessionId, Guid slideId, ReactionEmoji emoji, int count)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (await IncrementAsync(db, sessionId, slideId, emoji, count))
        {
            return;
        }
        db.ReactionTotals.Add(new ReactionTotal { SessionId = sessionId, SlideId = slideId, Emoji = emoji, Count = count });
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException e) when (db.IsUniqueViolation(e, "PK_ReactionTotals"))
        {
            db.ChangeTracker.Clear();
            if (!await IncrementAsync(db, sessionId, slideId, emoji, count))
            {
                throw new InvalidOperationException("The total of session " + sessionId + " clashed on insert and was not there to increment.", e);
            }
        }
    }

    private static async Task<bool> IncrementAsync(AppDbContext db, Guid sessionId, Guid slideId, ReactionEmoji emoji, int count)
        => await db.ReactionTotals
            .Where(t => t.SessionId == sessionId && t.SlideId == slideId && t.Emoji == emoji)
            .ExecuteUpdateAsync(set => set.SetProperty(t => t.Count, t => t.Count + count)) > 0;

    // A duplicate PK_ReactionGuests is the guest already recorded, by an earlier write or by another pod's: written.
    private async Task AddGuestAsync(Guid sessionId, string guestId)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (await db.ReactionGuests.AnyAsync(g => g.SessionId == sessionId && g.GuestId == guestId))
        {
            return;
        }
        db.ReactionGuests.Add(new ReactionGuest { SessionId = sessionId, GuestId = guestId });
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException e) when (db.IsUniqueViolation(e, "PK_ReactionGuests"))
        {
            // Already written.
        }
    }
}
