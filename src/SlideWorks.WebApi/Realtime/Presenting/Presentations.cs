using System.Collections.Immutable;
using System.Security.Cryptography;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Presenting;

// The presentations registry (P2, P4, P7, P10): one state per deck, held in ILiveStore under present:<deck id> so every pod
// sees it (C9). Each deck's state is changed only under lock present:<deck id> (ILiveLocks), read there, changed and written
// back with CompareAndSetAsync on the version read (a refused write fails the call with LiveUnavailableException). The lock is
// also held while the connection joins or leaves the present:{deckId} group and while the new state is sent there, so the group
// receives states in seq order. Observers run after the lock is let go, on the pod that took the change. Every check that can
// refuse a call runs before anything changes, so a refused call changes, sends and notifies nothing. Every persisted write
// refreshes present:decks first and fails the call when that fails (nothing is then written); a hub fan-out failure after the
// write is only logged. A state with no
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
// _closed marks and _joining reservations. SignalR runs OnDisconnectedAsync (LeaveAllAsync) without waiting for the connection's
// hub calls still in flight, so a join can still be on its way when its connection's leave has already run. LeaveAllAsync
// therefore marks the connection closed, and a join persists only after it reserved the connection in the same step under
// _indexLock that found it not closed; LeaveAllAsync then waits for the reservations made before the mark, so a join is refused
// before it persists, or is applied (or undone) in full before the leave walks the index. Marks are pruned after KEEP_CLOSED, timed with the monotonic TimeProvider timestamp.
[RegisterSingleton(For = typeof(IPresentations))]
public sealed class Presentations(
    IHubContext<DeckHub> hub,
    IServiceScopeFactory scopes,
    TimeProvider clock,
    ILiveStore store,
    ILiveLocks locks,
    ILivePods pods,
    IWheelDraw draw,
    IEnumerable<IPresentationObserver> observers,
    ILogger<Presentations> logger) : IPresentations
{
    public const int LABEL_MAX = 60;

    public static readonly TimeSpan KEEP_IDLE = TimeSpan.FromHours(2);

    // How long a closed connection stays marked, which bounds how long its in-flight join may take to be refused.
    public static readonly TimeSpan KEEP_CLOSED = TimeSpan.FromMinutes(10);

    // How long after a move entered a quiz slide the same move is taken as that press sent again, and after Play again a move
    // to the winners as sent before it (Live.Move).
    public static readonly TimeSpan SAME_ENTRY = TimeSpan.FromSeconds(1);

    // How long a move onto a quiz waits to read where it was left.
    public static readonly TimeSpan RESUME_LIMIT = TimeSpan.FromSeconds(1);

    // JoinAsync's refusal for a connection that closed while the join was in flight. Nobody receives it.
    public const string CONNECTION_CLOSED = "Connection closed";

    // SetWheel's refusal for no request at all. A request without a command never binds.
    public const string NO_WHEEL_COMMAND = "SetWheel needs a command";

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
    private readonly Dictionary<string, JoinsInFlight> _joining = new(StringComparer.Ordinal);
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
        var abort = HubCallAbort.Token;
        RefuseIfClosed(connectionId, abort);
        PresentationState state;
        var accepted = new List<PresentationState>();
        JoinReservation? reservation = null;
        try
        {
            await using (await LockAsync(deckId))
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await using var transaction = await db.Database.BeginTransactionAsync();
                await db.LockAsync($"deck:{deckId}");
                // From here until the join is applied or undone AND its observers were told, LeaveAllAsync of this connection waits
                // for it: a refused call changes and notifies nothing, and an accepted one is whole, and told, before the leave runs.
                var facts = await DeckFactsAsync(db, deckId) ?? throw new HubException(DeckHub.DECK_NOT_FOUND);
                reservation = ReserveJoin(connectionId, abort);
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted) ?? await CreateAsync(deckId, facts, resume, now);
                var memento = live.Remember();
                var before = live.Control();
                var replaced = live.Join(connectionId, clientId, role, Label(label)).ToList();
                live.ReleaseControlIfGone();
                if (role == PresentationRole.Phone)
                {
                    live.Claim(connectionId, name, take: false);
                }
                // Persist first: a refused or failed write changes no group and no index. Only then is the connection indexed and added
                // to the group (bounded by the call's abort token, so a connection that closed meanwhile is not waited for), and only
                // after that do the replaced connections leave theirs.
                state = await PersistAsync(live, now, accepted);
                try
                {
                    await ApplyJoinAsync(connectionId, deckId, replaced, abort);
                }
                catch (Exception e)
                {
                    await UndoJoinAsync(live, memento, connectionId, now, accepted, abort);
                    if (e is OperationCanceledException && abort.IsCancellationRequested)
                    {
                        throw new HubException(CONNECTION_CLOSED);
                    }
                    throw;
                }
                await transaction.CommitAsync();
                await BroadcastAsync(live, state, before);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
            reservation?.Dispose();
        }
        return new PresentationJoined(state, PresentationClock.MinutesSinceMidnight(clock.GetUtcNow(), timeZone));
    }

    public async Task<PresentationState> UpdateAsync(string connectionId, string deckId, PresentationUpdate update)
    {
        var facts = await DeckFactsAsync(deckId);
        var entry = await QuizEntryAsync(deckId, facts, update);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await JoinedAsync(connectionId, deckId, facts, now, accepted);
                var from = live.Stored.Slide;
                var opening = update.Opening && live.Stored.Untouched;
                live.Move(update, facts!.Steps, facts.Wheels, draw, now, entry);
                // The opening move arrives even on the slide it was created on (slide 1, at a later step): the countdown the
                // creation made has ended, and the talk that begins there gets its own.
                if (live.Stored.Slide != from || opening)
                {
                    live.Arrive(opening, facts.Timers, now);
                }
                state = await AcceptAsync(live, now, accepted);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    // Null unless the update moves from another slide onto a quiz slide. Read before the deck's lock, so a slow read holds
    // no other device up, and waited for RESUME_LIMIT at most. A quiz never refuses or fails a move: a read that fails or
    // takes too long is logged and the move keeps its own step. A deck without a quiz slide reads nothing here.
    private async Task<QuizEntry?> QuizEntryAsync(string deckId, DeckFacts? facts, PresentationUpdate update)
    {
        if (facts == null)
        {
            return null;
        }
        var slide = Math.Clamp(update.Slide, 1, Math.Max(1, facts.Layouts.Count));
        if (facts.Layouts.ElementAtOrDefault(slide - 1) != QuizContent.LAYOUT
            || await PeekAsync(deckId) is not { } live || live.Stored.Slide == slide)
        {
            return null;
        }
        try
        {
            // In its own task, which keeps its scope until the read ends, however long the move waited for it.
            using var waiting = new CancellationTokenSource();
            var limit = Task.Delay(RESUME_LIMIT, clock, waiting.Token);
            var read = Task.Run(
                async () =>
                {
                    await using var scope = scopes.CreateAsyncScope();
                    return await scope.ServiceProvider.GetRequiredService<IQuizResume>().StepAsync(deckId, slide);
                },
                CancellationToken.None);
            if (await Task.WhenAny(read, limit) != read)
            {
                throw new TimeoutException($"Reading where the quiz was left took longer than {RESUME_LIMIT}.");
            }
            await waiting.CancelAsync();
            return new QuizEntry(slide, await read);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Reading where the quiz on slide {Slide} of deck {DeckId} was left failed", slide, deckId);
            return new QuizEntry(slide, null);
        }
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
                state = await AcceptAsync(live, now, accepted);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    public async Task<PresentationState> SetCountdownAsync(string connectionId, string deckId, CountdownRequest request)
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
                // A command with nothing to do is not a change: no seq, nothing sent, nobody told.
                state = live.Count(request, facts!.Timers, now) ? await AcceptAsync(live, now, accepted) : live.Snapshot(now);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    public async Task<PresentationState> SetWheelAsync(string connectionId, string deckId, WheelRequest request)
    {
        // The hub binds a null argument.
        if (request == null)
        {
            throw new HubException(NO_WHEEL_COMMAND);
        }
        var facts = await DeckFactsAsync(deckId);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await JoinedAsync(connectionId, deckId, facts, now, accepted);
                // As a countdown's: a command with nothing to do is not a change.
                state = live.Turn(request, facts!.Wheels, draw, now) ? await AcceptAsync(live, now, accepted) : live.Snapshot(now);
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
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted);
                var before = live?.Control();
                PresentationState? state = null;
                if (live != null && live.Leave(connectionId, now))
                {
                    live.ReleaseControlIfGone();
                    // Persist first: a refused or failed write leaves the group and the index as they were.
                    state = await PersistAsync(live, now, accepted);
                }
                await hub.Groups.RemoveFromGroupAsync(connectionId, DeckHub.PresentationGroupName(deckId));
                Unindex(connectionId, deckId);
                if (live != null && state != null)
                {
                    await BroadcastAsync(live, state, before);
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
        Task joins = Task.CompletedTask;
        lock (_indexLock)
        {
            MarkClosed(connectionId);
            if (_joining.TryGetValue(connectionId, out var inFlight))
            {
                joins = inFlight.Done.Task;
            }
        }
        // A join that reserved the connection before it was marked closed is applied (indexed) or undone in full first, so the
        // index read below is complete and no join persists for a connection this leave has already walked.
        await joins;
        ImmutableHashSet<string>? decks;
        lock (_indexLock)
        {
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
                    await RefreshDeckSetAsync(live.DeckId);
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

    public async Task<LivePresentationsView> ListLiveAsync(Func<IReadOnlyCollection<string>, Task<IReadOnlySet<string>>> presentable)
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
        var ids = await presentable([.. snapshots.Select(s => s.State.DeckId).Distinct(StringComparer.Ordinal)]);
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
                    await AcceptAsync(live, now, accepted);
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
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await using var transaction = await db.Database.BeginTransactionAsync();
                await db.LockAsync($"deck:{deckId}");
                var now = Now();
                var facts = await DeckFactsAsync(db, deckId) ?? throw new NotFoundException(DeckReader.NOT_FOUND);
                var existing = await CurrentAsync(deckId, now, accepted);
                if (existing != null)
                {
                    await transaction.CommitAsync();
                    return existing.Snapshot(now);
                }
                state = await AcceptAsync(await CreateAsync(deckId, facts, resume: null, now), now, accepted);
                await transaction.CommitAsync();
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    public async Task ToQuizStartAsync(string deckId)
    {
        var facts = await DeckFactsAsync(deckId);
        if (facts == null || !facts.Layouts.Contains(QuizContent.LAYOUT))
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
                if (live != null && live.Stored.Step != 0 && facts.Layouts.ElementAtOrDefault(live.Stored.Slide - 1) == QuizContent.LAYOUT)
                {
                    live.ToStepZero();
                    await AcceptAsync(live, now, accepted);
                }
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
    }

    // A deck without a wheel slide, whose presentation keeps no wheel, has nothing to forget and nothing is locked.
    public async Task ToLiveWheelsAsync(string deckId)
    {
        if (await PeekAsync(deckId) is not { } found
            || await DeckFactsAsync(deckId) is not { } facts
            || (found.Stored.Wheels.Count == 0 && facts.Wheels.All(wheel => wheel == null)))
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
                if (live != null && live.ForgetWheels(facts.Wheels))
                {
                    await AcceptAsync(live, now, accepted);
                }
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
    }

    // A presentation with no countdown and no used timer has nothing to forget, so the deck is not read and nothing is locked.
    public async Task ToLiveCountdownAsync(string deckId)
    {
        if (await PeekAsync(deckId) is not { } found
            || (found.Stored.Countdown == null && found.Stored.CountdownUsed.Count == 0)
            || await DeckFactsAsync(deckId) is not { } facts)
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
                if (live != null && live.GoLive(facts.Timers, now))
                {
                    await AcceptAsync(live, now, accepted);
                }
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
    }

    public async Task ToRestartedQuizAsync(string deckId, int slide, IReadOnlyList<int> winners)
    {
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                var live = await CurrentAsync(deckId, now, accepted);
                if (live != null && live.Stored.Slide == slide && winners.Contains(live.Stored.Step))
                {
                    live.ToRestartedQuiz(winners, now);
                    await AcceptAsync(live, now, accepted);
                }
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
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
            await AcceptAsync(live, now, accepted, before);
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
    // once, by a compare-and-set that expects the key absent (version 0): when another pod got there first, its state (and epoch) is the one used. Under the lock.
    private async Task<Live> CreateAsync(string deckId, DeckFacts? facts, PresentationResume? resume, Instant now)
    {
        var live = new Live(clock, pods.Id, deckId, StoredPresentation.CreateFor(NewEpoch(), facts?.TalkMinutes, pods.Id, now), version: 0);
        if (resume != null)
        {
            live.Resume(resume, facts?.Steps ?? [], facts?.Timers ?? [], now);
        }
        else
        {
            live.Arrive(opening: false, facts?.Timers ?? [], now);
            live.Stored.Untouched = true;
        }
        live.ArriveOnWheel(facts?.Wheels ?? []);
        await RefreshDeckSetAsync(deckId);
        if (await store.CompareAndSetVersionAsync(LiveKeys.Present(deckId), 0, live.Stored, STORE_TTL) is var created and not 0)
        {
            live.Written(created);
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
        return live;
    }

    public async Task<PresentationState> ReportCountdownSoundAsync(string connectionId, string deckId, bool blocked)
    {
        var facts = await DeckFactsAsync(deckId);
        PresentationState state;
        var accepted = new List<PresentationState>();
        try
        {
            await using (await LockAsync(deckId))
            {
                var now = Now();
                // Any window may say this: it drives nothing, so a phone needs no control for it.
                var live = await JoinedAsync(connectionId, deckId, facts, now, accepted, drives: false);
                state = live.ReportSound(connectionId, blocked) ? await AcceptAsync(live, now, accepted) : live.Snapshot(now);
            }
        }
        finally
        {
            await NotifyAsync(accepted);
        }
        return state;
    }

    // The state this connection may change: refused with NOT_PRESENTING, before anything changes, when the deck is gone,
    // has no state, or this connection holds no entry in it; with NOT_IN_CONTROL, when the call drives the talk, for a
    // phone that is not in control. Under the lock.
    private async Task<Live> JoinedAsync(
        string connectionId, string deckId, DeckFacts? facts, Instant now, List<PresentationState> accepted, bool drives = true)
    {
        var live = facts == null ? null : await CurrentAsync(deckId, now, accepted);
        if (live == null || !live.Holds(connectionId))
        {
            throw new HubException(DeckHub.NOT_PRESENTING);
        }
        if (drives && !live.CanDrive(connectionId))
        {
            throw new HubException(DeckHub.NOT_IN_CONTROL);
        }
        return live;
    }

    // Writes the state back on the version it was read at. A refused write means another pod changed it under a lapsed lease.
    // Nothing else runs here, so a throw means nothing was persisted.
    private async Task SaveAsync(Live live, TimeSpan? ttl = null)
    {
        var version = await store.CompareAndSetVersionAsync(LiveKeys.Present(live.DeckId), live.Version, live.Stored, ttl ?? STORE_TTL);
        if (version == 0)
        {
            throw new LiveUnavailableException($"The presentation of deck {live.DeckId} changed on another pod while this call held its lock.", null);
        }
        live.Written(version);
    }

    // Every persisted write (not the tombstone) also refreshes the deck's membership of present:decks and its TTL (D25). It runs
    // BEFORE the state write, and a failure propagates (LiveUnavailableException): nothing was persisted, so nothing is accepted.
    // The refresh is idempotent, so a state write that is refused afterwards leaves at worst a deck in the set with no state,
    // which ListLiveAsync cleans up.
    private async Task RefreshDeckSetAsync(string deckId) => await store.SetAddAsync(LiveKeys.PRESENT_DECKS, deckId, STORE_TTL);

    // Refreshes present:decks, then raises seq and stores the state. Once the write succeeds the state is accepted: it is added to
    // accepted at once, before any later step that can throw, so the observers see it. Under the lock.
    private async Task<PresentationState> PersistAsync(Live live, Instant now, List<PresentationState> accepted)
    {
        await RefreshDeckSetAsync(live.DeckId);
        live.Stored.Seq++;
        await SaveAsync(live);
        var state = live.Snapshot(now);
        accepted.Add(state);
        return state;
    }

    // Persists, then sends the state to the group (and control when it changed from before). Under the lock.
    private async Task<PresentationState> AcceptAsync(Live live, Instant now, List<PresentationState> accepted, PresentationControl? before = null)
    {
        var state = await PersistAsync(live, now, accepted);
        await BroadcastAsync(live, state, before);
        return state;
    }

    // The hub fan-out of an accepted state. A failure is logged: the state is stored and goes to the observers regardless.
    private async Task BroadcastAsync(Live live, PresentationState state, PresentationControl? before)
    {
        try
        {
            await hub.Clients.Group(DeckHub.PresentationGroupName(live.DeckId)).SendAsync(DeckHub.PRESENTATION_STATE_METHOD, state);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Sending the accepted state of deck {DeckId} to its group failed", live.DeckId);
        }
        if (before != null)
        {
            await SendControlIfChangedAsync(live, before);
        }
    }

    // Sends presentationControl to the group when the holder is not what it was before. The change was already stored, so a
    // failed send is logged. Under the lock.
    private async Task SendControlIfChangedAsync(Live live, PresentationControl before)
    {
        var control = live.Control();
        if (control == before)
        {
            return;
        }
        try
        {
            await hub.Clients.Group(DeckHub.PresentationGroupName(live.DeckId)).SendAsync(DeckHub.PRESENTATION_CONTROL_METHOD, control);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Sending the control change of deck {DeckId} to its group failed", live.DeckId);
        }
    }

    // After the join was persisted: the connection is indexed (so a disconnect finds the durable join whatever happens next) and
    // added to its group. Only when that succeeded do the replaced connections leave theirs, best effort: their stored entries are
    // gone already, and a replaced connection that is still indexed is cleaned up by its own disconnect.
    private async Task ApplyJoinAsync(string connectionId, string deckId, IReadOnlyList<string> replaced, CancellationToken abort)
    {
        Index(connectionId, deckId);
        abort.ThrowIfCancellationRequested();
        await hub.Groups.AddToGroupAsync(connectionId, DeckHub.PresentationGroupName(deckId), abort);
        foreach (var gone in replaced)
        {
            try
            {
                await hub.Groups.RemoveFromGroupAsync(gone, DeckHub.PresentationGroupName(deckId), abort);
                Unindex(gone, deckId);
            }
            catch (Exception e)
            {
                logger.LogError(e, "Removing the replaced connection {ConnectionId} from deck {DeckId}'s group failed", gone, deckId);
            }
        }
    }

    // The join was persisted but its group step failed: persists the pre-join state (the replaced connections are entries again,
    // control is as it was) FIRST. Only when that write succeeded does the connection leave the index and the group. When it is
    // refused or fails the durable join stays, so the connection stays indexed for its disconnect to find and remove. The
    // replaced connections' memberships were never touched. A failure here is logged; the original failure is what the caller gets.
    private async Task UndoJoinAsync(Live live, JoinMemento memento, string connectionId, Instant now, List<PresentationState> accepted, CancellationToken abort)
    {
        try
        {
            var before = live.Control();
            live.Rollback(memento, now);
            var state = await PersistAsync(live, now, accepted);
            Unindex(connectionId, live.DeckId);
            if (!abort.IsCancellationRequested)
            {
                await hub.Groups.RemoveFromGroupAsync(connectionId, DeckHub.PresentationGroupName(live.DeckId), CancellationToken.None);
            }
            await BroadcastAsync(live, state, before);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Undoing the failed join of connection {ConnectionId} to deck {DeckId} failed", connectionId, live.DeckId);
        }
    }

    // Takes this connection's join reservation, in the same step under _indexLock that checks it has not closed: refused with
    // CONNECTION_CLOSED (nothing persisted, nobody notified) when it has, or when the call was aborted. LeaveAllAsync waits for
    // the reservations of the connection it marks closed.
    private JoinReservation ReserveJoin(string connectionId, CancellationToken abort)
    {
        lock (_indexLock)
        {
            if (_closed.Contains(connectionId) || abort.IsCancellationRequested)
            {
                throw new HubException(CONNECTION_CLOSED);
            }
            if (!_joining.TryGetValue(connectionId, out var inFlight))
            {
                _joining[connectionId] = inFlight = new JoinsInFlight();
            }
            inFlight.Count++;
        }
        return new JoinReservation(this, connectionId);
    }

    private void ReleaseJoin(string connectionId)
    {
        lock (_indexLock)
        {
            if (!_joining.TryGetValue(connectionId, out var inFlight) || --inFlight.Count > 0)
            {
                return;
            }
            _joining.Remove(connectionId);
            inFlight.Done.TrySetResult();
        }
    }

    // Refuses a connection that closed, or whose call was aborted, before anything is persisted for it.
    private void RefuseIfClosed(string connectionId, CancellationToken abort)
    {
        bool closed;
        lock (_indexLock)
        {
            closed = _closed.Contains(connectionId);
        }
        if (closed || abort.IsCancellationRequested)
        {
            throw new HubException(CONNECTION_CLOSED);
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

    // The connection -> decks index LeaveAllAsync walks. A connection with no decks left has no row. Only a join that holds a
    // reservation indexes, and the reservation was refused for a closed connection, so no closed check is needed here.
    private void Index(string connectionId, string deckId)
    {
        lock (_indexLock)
        {
            _decksByConnection[connectionId] = _decksByConnection.TryGetValue(connectionId, out var decks) ? decks.Add(deckId) : [deckId];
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

    // The deck's owner-independent facts the registry needs: its talk length and each live slide's step count, layout, timer and
    // wheel, in order.
    // Null when the deck no longer exists.
    private async Task<DeckFacts?> DeckFactsAsync(string deckId)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await DeckFactsAsync(db, deckId);
    }

    private static async Task<DeckFacts?> DeckFactsAsync(AppDbContext db, string deckId)
    {
        var deck = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => new { d.TalkMinutes }).SingleOrDefaultAsync();
        if (deck == null)
        {
            return null;
        }
        var slides = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            // Slots are read only for the slides whose timer or wheel needs them.
            .Select(s => new
            {
                s.Id,
                s.Steps,
                s.Layout,
                s.TimerJson,
                SlotsJson = s.TimerJson != null || s.Layout == WheelLayout.NAME ? s.SlotsJson : null,
            })
            .ToListAsync();
        return new DeckFacts(
            deck.TalkMinutes,
            [.. slides.Select(s => s.Steps)],
            [.. slides.Select(s => s.Layout)],
            [.. slides.Select(s => DeckTimer.Read(deckId, s.Id, s.Layout, s.TimerJson, s.SlotsJson))],
            [.. slides.Select(s => WheelOf(s.Id, s.Layout, s.SlotsJson))]);
    }

    private static LiveWheel? WheelOf(Guid slideId, string layout, string? slotsJson)
        => slotsJson != null && DeckWheel.Read(slideId, layout, slotsJson) is { } wheel
            ? new LiveWheel(wheel, DeckWheel.KeyOf(slideId, JsonSerializer.Deserialize<JsonElement>(slotsJson)))
            : null;

    private static string NewEpoch() => $"p-{Convert.ToHexString(RandomNumberGenerator.GetBytes(6)).ToLowerInvariant()}";

    private sealed class JoinsInFlight
    {
        public int Count { get; set; }

        public TaskCompletionSource Done { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    private sealed class JoinReservation(Presentations owner, string connectionId) : IDisposable
    {
        public void Dispose() => owner.ReleaseJoin(connectionId);
    }

    private sealed record DeckFacts(
        int? TalkMinutes,
        IReadOnlyList<int> Steps,
        IReadOnlyList<string> Layouts,
        IReadOnlyList<DeckTimer> Timers,
        IReadOnlyList<LiveWheel?> Wheels);
}
