using System.Collections.Immutable;
using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Presenting;

// The presentations registry (P2, P4, P7, P10): one state per deck, held in ILiveStore under present:<deck id> so every pod
// sees it (C9). Each deck's state is changed only under lock present:<deck id> (ILiveLocks), read there, changed and written
// back with CompareAndSetAsync on the version read (a refused write fails the call with LiveUnavailableException). The lock is
// also held while the connection joins or leaves the present:{deckId} group and while the new state is sent there, so the group
// receives states in seq order. Observers run after the lock is let go, on the pod that took the change. Every check that can
// refuse a call runs before anything changes, so a refused call changes, sends and notifies nothing. A state with no
// connections is kept for KEEP_IDLE and dropped by the next call that finds it (no timer). Reads that change nothing
// (GetAsync, ControlAsync, RoleOfAsync, RoleAndControlAsync) take no lock: one store read is atomic.
//
// Entries carry the id of the pod that holds the connection. A read drops the entries of a pod ILivePods no longer lists, and a
// control holder whose entry is gone is released, the way a restart clears it in one process.
//
// Durations (the running talk timer, KEEP_IDLE, the started label's age) are measured from a Mark: on the pod that wrote it
// between monotonic TimeProvider timestamps, so a wall-clock step (NTP, a VM or WSL clock sync) neither adds nor removes time;
// on another pod by the wall clock (cross-pod skew accepted). The wall clock is also read for clockMinutes.
//
// Pod-local and so allowed in memory: _decksByConnection (only LeaveAllAsync, on the connection's own pod, reads it) and the
// _closed marks. SignalR runs OnDisconnectedAsync (LeaveAllAsync) without waiting for the connection's hub calls still in
// flight, so a join can still be on its way when its connection's leave has already run. LeaveAllAsync therefore marks the
// connection closed, and a join adds its entry only if, in the same step under _indexLock, it finds the connection not closed
// and indexes it. Marks are pruned after KEEP_CLOSED, timed with the monotonic TimeProvider timestamp.
[RegisterSingleton(For = typeof(IPresentations))]
public sealed class Presentations(
    IHubContext<DeckHub> hub,
    IServiceScopeFactory scopes,
    TimeProvider clock,
    ILiveStore store,
    ILiveLocks locks,
    ILivePods pods,
    IEnumerable<IPresentationObserver> observers,
    ILogger<Presentations> logger) : IPresentations
{
    public const int LABEL_MAX = 60;

    public static readonly TimeSpan KEEP_IDLE = TimeSpan.FromHours(2);

    // How long a closed connection stays marked, which bounds how long its in-flight join may take to be refused.
    public static readonly TimeSpan KEEP_CLOSED = TimeSpan.FromMinutes(10);

    // JoinAsync's refusal for a connection that closed while the join was in flight. Nobody receives it.
    public const string CONNECTION_CLOSED = "Connection closed";

    // Conductor decision D25 (amends C9): present:<deck id> and present:decks carry the 12 h area TTL, refreshed on every
    // persisted write, not LiveKeys.PresentingTtl. The 2 h KEEP_IDLE is judged from the state's own idle mark (monotonic on the
    // pod that wrote it), and applied as a CAS-fenced transition (see CurrentAsync). A 2 h key TTL on the wall clock would drop a
    // presentation whose wall clock stepped forward while monotonic time had not (PresentationWallClockTests).
    private static readonly TimeSpan STORE_TTL = LiveKeys.AreaTtl;

    // How long the marker an expiry leaves stays: longer than a lock lease, so a holder whose lease lapsed finds its write
    // refused instead of recreating or deleting what another pod did since.
    private static readonly TimeSpan TOMBSTONE_TTL = TimeSpan.FromMinutes(1);

    private readonly Dictionary<string, ImmutableHashSet<string>> _decksByConnection = new(StringComparer.Ordinal);
    private readonly HashSet<string> _closed = new(StringComparer.Ordinal);
    private readonly Queue<(string ConnectionId, long ClosedAt)> _closedOrder = new();
    private readonly Lock _indexLock = new();
    private readonly IPresentationObserver[] _observers = observers.ToArray();

    public async Task<PresentationJoined> JoinAsync(
        string connectionId,
        string deckId,
        string clientId,
        PresentationRole role,
        string label,
        string timeZone,
        PresentationResume? resume,
        string? name = null)
    {
        var facts = await DeckFactsAsync(deckId);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                if (!TryIndex(connectionId, deckId))
                {
                    throw new HubException(CONNECTION_CLOSED);
                }
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted) ?? await CreateAsync(deckId, facts, resume, now);
                var before = live.Control();
                foreach (var replaced in live.Join(connectionId, clientId, role, Label(label)))
                {
                    await hub.Groups.RemoveFromGroupAsync(replaced, DeckHub.PresentationGroupName(deckId));
                    Unindex(replaced, deckId);
                }
                await hub.Groups.AddToGroupAsync(connectionId, DeckHub.PresentationGroupName(deckId));
                live.ReleaseControlIfGone();
                if (role == PresentationRole.Phone)
                {
                    live.Claim(connectionId, name, take: false);
                }
                state = await AcceptAsync(live, now);
                accepted.Add(state);
                await SendControlIfChangedAsync(live, before);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return new PresentationJoined(state, PresentationClock.MinutesSinceMidnight(clock.GetUtcNow(), timeZone));
    }

    public async Task<PresentationState> UpdateAsync(string connectionId, string deckId, PresentationUpdate update)
    {
        var facts = await DeckFactsAsync(deckId);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await JoinedAsync(connectionId, deckId, facts, now, accepted);
                live.Move(update, facts!.Steps, now);
                state = await AcceptAsync(live, now);
                accepted.Add(state);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    public async Task<PresentationState> SetTimerAsync(string connectionId, string deckId, TimerCommand command)
    {
        var facts = await DeckFactsAsync(deckId);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await JoinedAsync(connectionId, deckId, facts, now, accepted);
                live.Time(command, now);
                state = await AcceptAsync(live, now);
                accepted.Add(state);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    public async Task LeaveAsync(string connectionId, string deckId)
    {
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                await hub.Groups.RemoveFromGroupAsync(connectionId, DeckHub.PresentationGroupName(deckId));
                Unindex(connectionId, deckId);
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted);
                var before = live?.Control();
                if (live != null && live.Leave(connectionId, now))
                {
                    live.ReleaseControlIfGone();
                    accepted.Add(await AcceptAsync(live, now));
                    await SendControlIfChangedAsync(live, before!);
                }
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
    }

    public async Task<IReadOnlyList<string>> LeaveAllAsync(string connectionId)
    {
        ImmutableHashSet<string>? decks;
        lock (_indexLock)
        {
            MarkClosed(connectionId);
            _decksByConnection.TryGetValue(connectionId, out decks);
        }
        foreach (var deckId in decks ?? [])
        {
            await LeaveAsync(connectionId, deckId);
        }
        return [.. decks ?? []];
    }

    public async Task<PresentationControl> ControlAsync(string deckId)
        => (await PeekAsync(deckId))?.Control() ?? new PresentationControl(deckId, null, null);

    public async Task<RoleAndControl> RoleAndControlAsync(string deckId, string connectionId)
    {
        var live = await PeekAsync(deckId);
        return live == null ? new RoleAndControl(null, false) : new RoleAndControl(live.RoleOf(connectionId), live.CanDrive(connectionId));
    }

    public async Task<PresentationControl> TakeControlAsync(string deckId, string connectionId, string? name)
    {
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var live = await CurrentAsync(deckId, Now(), accepted);
                if (live == null || live.RoleOf(connectionId) != PresentationRole.Phone)
                {
                    throw new HubException(DeckHub.NOT_PRESENTING);
                }
                var before = live.Control();
                live.Claim(connectionId, name, take: true);
                if (live.Control() != before)
                {
                    await SaveAsync(live);
                }
                await SendControlIfChangedAsync(live, before);
                return live.Control();
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
    }

    public async Task<PresentationRole?> RoleOfAsync(string deckId, string connectionId)
        => (await PeekAsync(deckId))?.RoleOf(connectionId);

    public async Task<LivePresentationsView> ListLiveAsync(Func<string, Task<bool>> canPresent)
    {
        var snapshots = new List<(PresentationState State, long CreatedAt, TimeSpan Age, string? InControl)>();
        var accepted = new List<PresentationState>();
        foreach (var deckId in await store.SetMembersAsync(LiveKeys.PRESENT_DECKS))
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted);
                if (live == null)
                {
                    // Its state expired in the store (or was dropped) without anyone removing it from the set.
                    await store.SetRemoveAsync(LiveKeys.PRESENT_DECKS, deckId);
                }
                else if (live.HasWindow)
                {
                    snapshots.Add((live.Snapshot(now), live.CreatedAtUtcMs, live.Age(now), live.Control().Name));
                }
            }
        }
        await NotifyAsync(accepted);
        if (snapshots.Count == 0)
        {
            return new LivePresentationsView([]);
        }
        var ids = new List<string>();
        foreach (var deckId in snapshots.Select(s => s.State.DeckId).Distinct(StringComparer.Ordinal))
        {
            if (await canPresent(deckId))
            {
                ids.Add(deckId);
            }
        }
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var decks = await db.Decks.AsNoTracking()
            .Where(d => ids.Contains(d.Id))
            .Select(d => new { d.Id, d.Title, Total = db.Slides.Count(s => s.DeckId == d.Id && s.DeletedAt == null) })
            .ToDictionaryAsync(d => d.Id, StringComparer.Ordinal);
        return new LivePresentationsView(snapshots
            .Where(s => decks.ContainsKey(s.State.DeckId))
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => new LivePresentation(
                s.State.DeckId,
                decks[s.State.DeckId].Title,
                s.State.Slide,
                decks[s.State.DeckId].Total,
                StartedLabel(s.Age),
                s.State.Connected.Select(c => new LiveWindow(c.Role, c.Label)).ToList(),
                s.InControl))
            .ToList());
    }

    public async Task TalkLengthChangedAsync(string deckId, int? minutes)
    {
        if (await PeekAsync(deckId) == null)
        {
            return;
        }
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted);
                if (live != null)
                {
                    live.TalkMinutes = minutes;
                    accepted.Add(await AcceptAsync(live, now));
                }
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
    }

    public async Task<PresentationState?> GetAsync(string deckId)
        => (await PeekAsync(deckId))?.Snapshot(Now());

    public async Task<PresentationState> StartAsync(string deckId)
    {
        var facts = await DeckFactsAsync(deckId);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var existing = await CurrentAsync(deckId, now, accepted);
                if (existing != null)
                {
                    return existing.Snapshot(now);
                }
                state = await AcceptAsync(await CreateAsync(deckId, facts, resume: null, now), now);
                accepted.Add(state);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    // "started just now" under a minute, then whole minutes, then hours and minutes.
    public static string StartedLabel(TimeSpan age)
    {
        var minutes = (int)Math.Max(0, age.TotalMinutes);
        return minutes switch
        {
            < 1 => "started just now",
            < 60 => $"started {minutes} min ago",
            _ when minutes % 60 == 0 => $"started {minutes / 60} h ago",
            _ => $"started {minutes / 60} h {minutes % 60} min ago",
        };
    }

    private static string Label(string? label)
    {
        var trimmed = (label ?? "").Trim();
        return trimmed.Length > LABEL_MAX ? trimmed[..LABEL_MAX].TrimEnd() : trimmed;
    }

    // Both clocks, read once per call so every duration in it is measured against the same instant.
    private Instant Now() => new(clock.GetUtcNow().ToUnixTimeMilliseconds(), clock.GetTimestamp());

    // The deck's state as stored, entries of dead pods dropped (in memory only), or null when it has none or has sat idle past
    // KEEP_IDLE. Takes no lock and writes nothing; the next locked call settles what it found.
    private async Task<Live?> PeekAsync(string deckId)
    {
        var now = Now();
        var live = await LoadAsync(deckId);
        if (live == null || live.Stored.Ended)
        {
            return null;
        }
        await DropDeadEntriesAsync(live, now);
        return live.Expired(now) ? null : live;
    }

    // The deck's current state, or null when it has none. Under the lock. Two things can change the state first, and each is a
    // CAS-fenced, accepted change:
    //  - entries held by dead pods (and the control their phone held) are dropped: seq rises and the state (and control, when it
    //    moved) go to the group like any other change, so clients drop a dead controller; the state is added to accepted for the
    //    observers, which the caller notifies after the lock is let go;
    //  - a state with no connections for KEEP_IDLE is replaced by a tombstone (Ended, short TTL) written on the version read. A
    //    refused write means a pod wrote since (the lease lapsed): nothing is deleted and the call fails with
    //    LiveUnavailableException, so the newer state survives. The store has no compare-and-delete.
    private async Task<Live?> CurrentAsync(string deckId, Instant now, List<PresentationState> accepted)
    {
        var live = await LoadAsync(deckId);
        if (live == null || live.Stored.Ended)
        {
            return null;
        }
        var before = live.Control();
        if (await DropDeadEntriesAsync(live, now))
        {
            accepted.Add(await AcceptAsync(live, now));
            await SendControlIfChangedAsync(live, before);
        }
        if (live.Expired(now))
        {
            live.Stored.Ended = true;
            live.Stored.Entries = [];
            await SaveAsync(live, TOMBSTONE_TTL);
            await store.SetRemoveAsync(LiveKeys.PRESENT_DECKS, deckId);
            return null;
        }
        return live;
    }

    private async Task<Live?> LoadAsync(string deckId)
    {
        var stored = await store.GetAsync<StoredPresentation>(LiveKeys.Present(deckId));
        return stored == null ? null : new Live(clock, pods.Id, deckId, stored.Value, stored.Version);
    }

    // Drops the entries of pods that no longer beat, and the control their phone held. This pod is always alive, so a state with
    // only its own entries costs no call.
    private async Task<bool> DropDeadEntriesAsync(Live live, Instant now)
    {
        var others = live.PodIds().Where(id => id != pods.Id).ToList();
        if (others.Count == 0)
        {
            return false;
        }
        var alive = await pods.AliveAsync(others);
        var dead = others.Where(id => !alive.Contains(id)).ToHashSet(StringComparer.Ordinal);
        return dead.Count > 0 && live.DropPods(dead, now);
    }

    // A new epoch from resume (clamped, its timer kept as sent), or at slide 1, step 0, timer notStarted. The epoch is minted
    // once, by SetIfAbsent: when another pod got there first, its state (and epoch) is the one used. Under the lock.
    private async Task<Live> CreateAsync(string deckId, DeckFacts? facts, PresentationResume? resume, Instant now)
    {
        var live = new Live(clock, pods.Id, deckId, StoredPresentation.CreateFor(NewEpoch(), facts?.TalkMinutes, pods.Id, now), version: 0);
        if (resume != null)
        {
            live.Resume(resume, facts?.Steps ?? [], now);
        }
        if (await store.SetIfAbsentAsync(LiveKeys.Present(deckId), live.Stored, STORE_TTL))
        {
            live.Written();
        }
        else
        {
            var other = await LoadAsync(deckId) ?? throw new LiveUnavailableException($"The presentation of deck {deckId} vanished while it was being created.", null);
            if (!other.Stored.Ended)
            {
                live = other;
            }
            else
            {
                // An expiry's tombstone: replace it on the version read, so a pod that created the state since wins.
                live = new Live(clock, pods.Id, deckId, live.Stored, other.Version);
                await SaveAsync(live);
            }
        }
        await store.SetAddAsync(LiveKeys.PRESENT_DECKS, deckId, STORE_TTL);
        return live;
    }

    // The state this connection may change: refused with NOT_PRESENTING, before anything changes, when the deck is gone,
    // has no state, or this connection holds no entry in it. Under the lock.
    private async Task<Live> JoinedAsync(string connectionId, string deckId, DeckFacts? facts, Instant now, List<PresentationState> accepted)
    {
        var live = facts == null ? null : await CurrentAsync(deckId, now, accepted);
        if (live == null || !live.Holds(connectionId))
        {
            throw new HubException(DeckHub.NOT_PRESENTING);
        }
        if (!live.CanDrive(connectionId))
        {
            throw new HubException(DeckHub.NOT_IN_CONTROL);
        }
        return live;
    }

    // Writes the state back on the version it was read at. A refused write means another pod changed it under a lapsed lease.
    // Every persisted write also refreshes the deck's membership of present:decks and its TTL (D25), except the tombstone.
    private async Task SaveAsync(Live live, TimeSpan? ttl = null)
    {
        if (!await store.CompareAndSetAsync(LiveKeys.Present(live.DeckId), live.Version, live.Stored, ttl ?? STORE_TTL))
        {
            throw new LiveUnavailableException($"The presentation of deck {live.DeckId} changed on another pod while this call held its lock.", null);
        }
        live.Written();
        if (ttl == null)
        {
            await store.SetAddAsync(LiveKeys.PRESENT_DECKS, live.DeckId, STORE_TTL);
        }
    }

    // Raises seq, stores the state and sends it to the group. Under the lock.
    private async Task<PresentationState> AcceptAsync(Live live, Instant now)
    {
        live.Stored.Seq++;
        await SaveAsync(live);
        var state = live.Snapshot(now);
        await hub.Clients.Group(DeckHub.PresentationGroupName(live.DeckId)).SendAsync(DeckHub.PRESENTATION_STATE_METHOD, state);
        return state;
    }

    // Sends presentationControl to the group when the holder is not what it was before. Under the lock.
    private async Task SendControlIfChangedAsync(Live live, PresentationControl before)
    {
        var control = live.Control();
        if (control != before)
        {
            await hub.Clients.Group(DeckHub.PresentationGroupName(live.DeckId)).SendAsync(DeckHub.PRESENTATION_CONTROL_METHOD, control);
        }
    }

    // Outside the lock: each state in turn to each observer; one that throws is logged and skipped.
    private async Task NotifyAsync(IReadOnlyList<PresentationState> states)
    {
        foreach (var state in states)
        {
            foreach (var observer in _observers)
            {
                try
                {
                    await observer.OnChangedAsync(state);
                }
                catch (Exception e)
                {
                    logger.LogError(e, "A presentation observer {Observer} threw for deck {DeckId}", observer.GetType().Name, state.DeckId);
                }
            }
        }
    }

    // The connection -> decks index LeaveAllAsync walks. A connection with no decks left has no row. False, with nothing
    // indexed, when the connection has closed.
    private bool TryIndex(string connectionId, string deckId)
    {
        lock (_indexLock)
        {
            if (_closed.Contains(connectionId))
            {
                return false;
            }
            _decksByConnection[connectionId] = _decksByConnection.TryGetValue(connectionId, out var decks) ? decks.Add(deckId) : [deckId];
            return true;
        }
    }

    // Under _indexLock: marks the connection closed and prunes the marks older than KEEP_CLOSED (monotonic timestamps).
    private void MarkClosed(string connectionId)
    {
        while (_closedOrder.TryPeek(out var oldest) && clock.GetElapsedTime(oldest.ClosedAt) >= KEEP_CLOSED)
        {
            _closedOrder.Dequeue();
            _closed.Remove(oldest.ConnectionId);
        }
        if (_closed.Add(connectionId))
        {
            _closedOrder.Enqueue((connectionId, clock.GetTimestamp()));
        }
    }

    private void Unindex(string connectionId, string deckId)
    {
        lock (_indexLock)
        {
            if (!_decksByConnection.TryGetValue(connectionId, out var decks))
            {
                return;
            }
            var left = decks.Remove(deckId);
            if (left.IsEmpty)
            {
                _decksByConnection.Remove(connectionId);
            }
            else
            {
                _decksByConnection[connectionId] = left;
            }
        }
    }

    private async Task<IAsyncDisposable> LockAsync(string deckId) => await locks.AcquireAsync(LiveKeys.PresentLock(deckId));

    // The deck's owner-independent facts the registry needs: its talk length and each live slide's step count, in order.
    // Null when the deck no longer exists.
    private async Task<DeckFacts?> DeckFactsAsync(string deckId)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var deck = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => new { d.TalkMinutes }).SingleOrDefaultAsync();
        if (deck == null)
        {
            return null;
        }
        var steps = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .Select(s => s.Steps)
            .ToListAsync();
        return new DeckFacts(deck.TalkMinutes, steps);
    }

    private static string NewEpoch() => $"p-{Convert.ToHexString(RandomNumberGenerator.GetBytes(6)).ToLowerInvariant()}";

    private sealed record DeckFacts(int? TalkMinutes, IReadOnlyList<int> Steps);
}
