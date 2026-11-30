using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// The roster of every deck's audience, held in ILiveStore so every pod sees it (J4, D22, C9). It tracks each audience connection
// (deck, guest id, connection id, pod id) in every phase; a guest counts once however many connections it has, and leaves when its last
// connection goes. While a deck has an open session it also writes the session's data (J8): an AudienceJoin row the first
// time each guest is counted in a session, and PeakJoined, the most guests counted at once.
//
// Two counts come out of it (SW-628). The joined count, which the owner hears, is every guest counted in the open session:
// it never drops, because a phone that locks or switches app closes its connection and would otherwise leave. CountAsync is
// the guests connected now, the denominator of a poll's response rate.
//
// State a second pod must see lives in the store: roster:<deck>:connections (one member per connection, carrying its pod and
// guest), roster:<deck>:joined, roster:<deck>:closed, roster-session:<deck> (the open session) and roster-conn:<connection>
// (its seat). Join, leave, open and close run under lock roster:<deck>. A read drops the connections of a pod that no longer
// heartbeats (ILivePods), so a dead pod's guests leave the count. Pod-local: the _recorded dedupe and the write batching.
//
// The roster is a singleton and AppDbContext is per request, so each write opens its own scope, as CachingCardRenderer does.
// It never reads the caller (ICurrentActor, IHttpContextAccessor): under long polling a hub call runs after its request has
// finished, and a guard test checks it.
[RegisterSingleton(For = typeof(IAudienceRoster))]
public sealed class AudienceRoster(
    IServiceScopeFactory scopes,
    IAudienceEvents events,
    ILiveStore store,
    ILiveLocks locks,
    ILivePods pods,
    TimeProvider clock,
    ILogger<AudienceRoster> log) : IAudienceRoster
{
    private const string CONNECTIONS = "connections";
    private const string JOINED = "joined";
    private const string CLOSED = "closed";
    private const int SEAT_ATTEMPTS = 8;

    private readonly Lock _gate = new();

    // Guests already written for a session this process, so a reconnect costs no query. After a restart the table decides.
    private readonly HashSet<(string SessionId, string GuestId)> _recorded = [];

    // The highest count written to a session's PeakJoined by this process; the update itself only ever raises the column.
    private readonly Dictionary<string, int> _peakWritten = new(StringComparer.Ordinal);

    public async Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId)
    {
        var key = LiveKeys.RosterConnection(connectionId);
        Counted counted;
        var seeded = false;
        while (true)
        {
            // A connection that joins another deck moves: its old deck's roster changes too, so both locks are held, taken in
            // ordinal order so two pods moving connections between the same decks cannot wait on each other.
            var movingFrom = (await store.GetAsync<ConnectionRecord>(key))?.Value.DeckId;
            await using var held = await AcquireDecksAsync(deckId, movingFrom);
            var existing = await store.GetAsync<ConnectionRecord>(key);
            if (existing != null && !held.Covers(existing.Value.DeckId))
            {
                // The connection moved to a deck we do not hold while we waited: take its locks and read again.
                continue;
            }
            // A connection that joins the same deck again keeps the slide-state group it is in, so the next placement can take
            // it out of that group; its pick is dropped, because JoinAudience reads in the primary language (SW-883 D11).
            string? placed = null;
            if (existing != null)
            {
                placed = existing.Value.DeckId == deckId ? existing.Value.Placed : null;
                await RemoveEntryAsync(connectionId, existing.Value);
            }
            var record = new ConnectionRecord(deckId, guestId, pods.Id, null, placed);
            await CommitAsync(key, existing?.Version ?? 0, record);
            await store.SetAddAsync(LiveKeys.Roster(deckId, CONNECTIONS), Entry.Encode(pods.Id, connectionId, guestId), LiveKeys.AreaTtl);
            // Only OpenedAsync and ClosedAsync decide the deck's session. A join may seed it when the roster has none (the first
            // join after a restart), but a null from the hub never clears it, a session id that differs from the open one is
            // ignored, and a session ClosedAsync closed never comes back: the join carries what the hub read before it ran.
            var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
            if (OpenSessionOf(marker) == null && sessionId != null && sessionId != (await store.GetAsync<string>(LiveKeys.Roster(deckId, CLOSED)))?.Value)
            {
                await OpenLockedAsync(deckId, sessionId, marker);
                seeded = true;
            }
            counted = await CountedLockedAsync(deckId, addEveryGuest: seeded, guestId);
            break;
        }
        await WriteAsync(counted);
        if (seeded && counted.SessionId != null)
        {
            return await SeedJoinedAsync(deckId, counted.SessionId) ?? counted.Joined;
        }
        return counted.Joined;
    }

    public async Task<RosterLeave?> LeaveAsync(string connectionId)
    {
        var key = LiveKeys.RosterConnection(connectionId);
        while (true)
        {
            if ((await store.GetAsync<ConnectionRecord>(key))?.Value is not { } found)
            {
                return null;
            }
            string? sessionId;
            int remaining;
            int joined;
            await using (await locks.AcquireAsync(LiveKeys.RosterLock(found.DeckId)))
            {
                // The record read before the lock may be gone (another pod's pruning, or this connection's own earlier leave) or
                // replaced (the connection rejoined, perhaps on another deck, which takes this deck's lock to move). Read it
                // again under the lock and remove what is there, so no entry of the connection is left behind.
                if ((await store.GetAsync<ConnectionRecord>(key))?.Value is not { } current)
                {
                    return null;
                }
                if (current.DeckId != found.DeckId)
                {
                    continue;
                }
                await store.DeleteAsync(key);
                sessionId = OpenSessionOf(await store.GetAsync<string>(LiveKeys.RosterSession(current.DeckId)));
                joined = (int)await store.SetCountAsync(LiveKeys.Roster(current.DeckId, JOINED));
                await store.SetRemoveAsync(LiveKeys.Roster(current.DeckId, CONNECTIONS), Entry.Encode(current.PodId, connectionId, current.GuestId));
                remaining = DistinctGuests(await LiveEntriesAsync(current.DeckId, underLock: true));
            }
            if (sessionId != null && remaining == 0)
            {
                await ForgetIfSessionGoneAsync(found.DeckId, sessionId);
            }
            // A lobby or ended connection leaves quietly: there is no count for the owner to hear. A live one leaves the joined
            // count as it was (SW-628).
            return sessionId == null ? null : new RosterLeave(found.DeckId, sessionId, joined);
        }
    }

    public async Task<string?> DeckOfAsync(string connectionId)
        => (await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(connectionId)))?.Value.DeckId;

    public async Task ChooseAsync(string connectionId, string language)
        => await UpdateSeatAsync(connectionId, record => record with { Chosen = language });

    public async Task<AudienceSeat?> PlaceAsync(string connectionId, string language)
    {
        var before = await UpdateSeatAsync(connectionId, record => record with { Placed = language });
        return before == null ? null : new AudienceSeat(connectionId, before.Chosen, before.Placed);
    }

    public async Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId)
    {
        var entries = await LiveEntriesAsync(deckId, underLock: false);
        var seats = await Task.WhenAll(entries.Select(async entry =>
        {
            var record = (await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(entry.ConnectionId)))?.Value;
            return record == null ? null : new AudienceSeat(entry.ConnectionId, record.Chosen, record.Placed);
        }));
        return [.. seats.OfType<AudienceSeat>()];
    }

    public async Task<int> CountAsync(string sessionId)
        => await OpenDeckOfAsync(sessionId) is { } deckId ? DistinctGuests(await LiveEntriesAsync(deckId, underLock: false)) : 0;

    public async Task<int> JoinedAsync(string sessionId)
        => await OpenDeckOfAsync(sessionId) is { } deckId ? (int)await store.SetCountAsync(LiveKeys.Roster(deckId, JOINED)) : 0;

    // TODO: count the distinct guests of the open session per placed language.
    public Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId) => Task.FromResult<IReadOnlyList<ReadingInCount>>([]);

    public async Task OpenedAsync(string deckId, string sessionId)
    {
        Counted counted;
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
            var previous = OpenSessionOf(marker);
            if (previous != null && previous != sessionId)
            {
                ForgetRecorded(previous);
                await store.DeleteAsync(ReverseKey(previous));
            }
            await OpenLockedAsync(deckId, sessionId, marker);
            counted = await CountedLockedAsync(deckId, addEveryGuest: true, null);
        }
        try
        {
            await WriteAsync(counted);
        }
        catch (Exception ex)
        {
            // The roster is bookkeeping and never gates Go live: the rows are retried as guests join, and a retried Go live
            // answers with the open session.
            log.LogError(ex, "Could not record the guests already waiting for session {SessionId}", sessionId);
        }
        await events.PublishAsync(new JoinedCount(deckId, counted.Joined));
    }

    public async Task ClosedAsync(string deckId, string sessionId)
    {
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            // Recorded even when the deck has no open session (after a restart, before any guest rejoined), so a join already
            // in flight with this session's id can't reopen it.
            await CloseLockedAsync(deckId, sessionId);
        }
    }

    // The deck's open session is the one given, or the session is not open and there is no deck.
    private async Task<string?> OpenDeckOfAsync(string sessionId)
    {
        var deckId = (await store.GetAsync<string>(ReverseKey(sessionId)))?.Value;
        if (deckId == null)
        {
            return null;
        }
        return await OpenSessionAsync(store, deckId) == sessionId ? deckId : null;
    }

    // Applies the change to the connection's seat as a compare-and-set, so a pick and a placement made together both land.
    // Returns the seat as it was, or null for a connection on no roster.
    private async Task<ConnectionRecord?> UpdateSeatAsync(string connectionId, Func<ConnectionRecord, ConnectionRecord> change)
    {
        var key = LiveKeys.RosterConnection(connectionId);
        for (var attempt = 0; attempt < SEAT_ATTEMPTS; attempt++)
        {
            if (await store.GetAsync<ConnectionRecord>(key) is not { } current)
            {
                return null;
            }
            if (await store.CompareAndSetAsync(key, current.Version, change(current.Value), LiveKeys.AreaTtl))
            {
                return current.Value;
            }
        }
        throw new InvalidOperationException($"The seat of connection {connectionId} changed {SEAT_ATTEMPTS} times while it was being updated");
    }

    private void ForgetRecorded(string sessionId)
    {
        lock (_gate)
        {
            _recorded.RemoveWhere(r => r.SessionId == sessionId);
            _peakWritten.Remove(sessionId);
        }
    }

    // The deck's open session, or null when it has none. A closed deck's marker holds a tombstone (empty), because a transition
    // is a compare-and-set and a delete cannot be one. The relay reads it through here too.
    public static async Task<string?> OpenSessionAsync(ILiveStore store, string deckId)
        => OpenSessionOf(await store.GetAsync<string>(LiveKeys.RosterSession(deckId)));

    private static string? OpenSessionOf(LiveValue<string>? marker) => marker is { Value: { Length: > 0 } open } ? open : null;

    // D23 (C9 amendment): roster-session:<session id> holds the deck id, so CountAsync and JoinedAsync, which take a session id,
    // find the deck. It is derived from the marker roster-session:<deck id>, which decides whether the session is open, so a
    // write or delete of it needs no version: a stale reverse key is ignored by OpenDeckOfAsync.
    private static string ReverseKey(string sessionId) => LiveKeys.RosterSession(sessionId);

    // C5: state read under a lease is written back on the version read; a refused write means the lease lapsed while this pod
    // was paused and someone else wrote, so the operation fails instead of overwriting them.
    private async Task CommitAsync<T>(string key, long version, T value)
    {
        if (!await store.CompareAndSetAsync(key, version, value, LiveKeys.AreaTtl))
        {
            throw new LiveUnavailableException($"The roster lock was lost while {key} was being changed", null);
        }
    }

    // Takes the roster locks of the decks in ordinal order, so two holders of the same pair cannot wait on each other.
    private async Task<HeldDecks> AcquireDecksAsync(params string?[] deckIds)
    {
        var held = new HeldDecks();
        var done = false;
        try
        {
            foreach (var deck in deckIds.OfType<string>().Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal))
            {
                held.Add(deck, await locks.AcquireAsync(LiveKeys.RosterLock(deck)));
            }
            done = true;
            return held;
        }
        finally
        {
            if (!done)
            {
                await held.DisposeAsync();
            }
        }
    }

    private sealed class HeldDecks : IAsyncDisposable
    {
        private readonly List<(string Deck, IAsyncDisposable Lease)> _held = [];

        public void Add(string deck, IAsyncDisposable lease) => _held.Add((deck, lease));

        public bool Covers(string deck) => _held.Any(h => h.Deck == deck);

        public async ValueTask DisposeAsync()
        {
            foreach (var (_, lease) in Enumerable.Reverse(_held))
            {
                await lease.DisposeAsync();
            }
        }
    }

    // Opens the session: the joined set starts empty and the peak written starts again (D22). The marker is the value read by
    // the caller under the lock.
    private async Task OpenLockedAsync(string deckId, string sessionId, LiveValue<string>? marker)
    {
        await CommitAsync(LiveKeys.RosterSession(deckId), marker?.Version ?? 0, sessionId);
        await store.SetAsync(ReverseKey(sessionId), deckId, LiveKeys.AreaTtl);
        await store.DeleteAsync(LiveKeys.Roster(deckId, JOINED));
        lock (_gate)
        {
            _peakWritten.Remove(sessionId);
        }
    }

    // Closes the deck's open session and remembers the given one as closed.
    private async Task CloseLockedAsync(string deckId, string sessionId)
    {
        var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
        var closed = await store.GetAsync<string>(LiveKeys.Roster(deckId, CLOSED));
        foreach (var id in new[] { OpenSessionOf(marker), sessionId }.OfType<string>().Distinct())
        {
            ForgetRecorded(id);
            await store.DeleteAsync(ReverseKey(id));
        }
        await CommitAsync(LiveKeys.Roster(deckId, CLOSED), closed?.Version ?? 0, sessionId);
        if (marker != null)
        {
            await CommitAsync(LiveKeys.RosterSession(deckId), marker.Version, string.Empty);
        }
        await store.DeleteAsync(LiveKeys.Roster(deckId, JOINED));
    }

    // Takes the connection's entry out of its deck's set; the caller replaces or deletes the connection's own record.
    private async Task RemoveEntryAsync(string connectionId, ConnectionRecord connection)
        => await store.SetRemoveAsync(LiveKeys.Roster(connection.DeckId, CONNECTIONS), Entry.Encode(connection.PodId, connectionId, connection.GuestId));

    private static int DistinctGuests(IReadOnlyList<Entry> entries) => entries.Select(e => e.GuestId).Distinct(StringComparer.Ordinal).Count();

    // The connections of the deck whose pod still heartbeats. Entries of a dead pod are removed from the roster, under the lock
    // (taken here unless the caller holds it), so its guests leave the count.
    private async Task<IReadOnlyList<Entry>> LiveEntriesAsync(string deckId, bool underLock)
    {
        var (alive, dead) = await ReadEntriesAsync(deckId);
        if (dead.Count == 0)
        {
            return alive;
        }
        if (underLock)
        {
            await PruneAsync(deckId, dead);
            return alive;
        }
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            // Re-read: another pod may have pruned, or a connection may have joined, while we waited.
            (alive, dead) = await ReadEntriesAsync(deckId);
            await PruneAsync(deckId, dead);
        }
        return alive;
    }

    private async Task<(List<Entry> Alive, List<Entry> Dead)> ReadEntriesAsync(string deckId)
    {
        var entries = (await store.SetMembersAsync(LiveKeys.Roster(deckId, CONNECTIONS))).Select(Entry.Decode).ToList();
        if (entries.Count == 0)
        {
            return ([], []);
        }
        var alivePods = await pods.AliveAsync([.. entries.Select(e => e.PodId).Distinct(StringComparer.Ordinal)]);
        return ([.. entries.Where(e => alivePods.Contains(e.PodId))], [.. entries.Where(e => !alivePods.Contains(e.PodId))]);
    }

    private async Task PruneAsync(string deckId, List<Entry> dead)
    {
        foreach (var entry in dead)
        {
            await store.SetRemoveAsync(LiveKeys.Roster(deckId, CONNECTIONS), entry.Encoded);
            await store.DeleteAsync(LiveKeys.RosterConnection(entry.ConnectionId));
        }
    }

    // The first join after a restart seeded the deck's session, so the guests counted before the restart are only in the
    // AudienceJoins rows: add them to the joined count. Returns the joined count after it, or null when the read failed or
    // the session changed meanwhile.
    private async Task<int?> SeedJoinedAsync(string deckId, string sessionId)
    {
        if (!Guid.TryParse(sessionId, out var id))
        {
            return null;
        }
        List<string> known;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            known = await db.AudienceJoins.AsNoTracking().Where(j => j.SessionId == id).Select(j => j.GuestId).ToListAsync();
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Could not read the guests already joined to session {SessionId}", sessionId);
            return null;
        }
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            if (await OpenSessionAsync(store, deckId) != sessionId)
            {
                return null;
            }
            foreach (var guest in known)
            {
                await store.SetAddAsync(LiveKeys.Roster(deckId, JOINED), guest, LiveKeys.AreaTtl);
            }
            return (int)await store.SetCountAsync(LiveKeys.Roster(deckId, JOINED));
        }
    }

    // The last guest left a deck whose session the roster still holds open. If the session row is gone (the deck was deleted
    // while live, so ClosedAsync never ran) or has ended, the entry would stay until its TTL.
    private async Task ForgetIfSessionGoneAsync(string deckId, string sessionId)
    {
        try
        {
            var open = Guid.TryParse(sessionId, out var id);
            if (open)
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                open = await db.AudienceSessions.AnyAsync(s => s.Id == id && s.EndedAt == null);
            }
            if (open)
            {
                return;
            }
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Could not check whether session {SessionId} is still open", sessionId);
            return;
        }
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            if (await OpenSessionAsync(store, deckId) == sessionId
                && DistinctGuests(await LiveEntriesAsync(deckId, underLock: true)) == 0)
            {
                await CloseLockedAsync(deckId, sessionId);
            }
        }
    }

    // The guests of the deck's open session that have no row yet, marked as written so a second connection doesn't repeat it.
    // The peak is written only when the count passes the last one written for the session. The joiner (or every guest, when a
    // session has just opened) is added to the joined set: a guest joining later is added by its own join.
    private async Task<Counted> CountedLockedAsync(string deckId, bool addEveryGuest, string? joiner)
    {
        var guests = (await LiveEntriesAsync(deckId, underLock: true)).Select(e => e.GuestId).Distinct(StringComparer.Ordinal).ToList();
        if (await OpenSessionAsync(store, deckId) is not { } sessionId)
        {
            return new Counted(deckId, null, guests.Count, 0, false, []);
        }
        foreach (var guest in addEveryGuest ? guests : guests.Where(g => g == joiner))
        {
            await store.SetAddAsync(LiveKeys.Roster(deckId, JOINED), guest, LiveKeys.AreaTtl);
        }
        var joined = (int)await store.SetCountAsync(LiveKeys.Roster(deckId, JOINED));
        lock (_gate)
        {
            var fresh = guests.Where(guest => _recorded.Add((sessionId, guest))).ToList();
            var writePeak = guests.Count > _peakWritten.GetValueOrDefault(sessionId);
            if (writePeak)
            {
                _peakWritten[sessionId] = guests.Count;
            }
            return new Counted(deckId, sessionId, guests.Count, joined, writePeak, fresh);
        }
    }

    // SW-286: group commit. A room of guests joining at once would each open a scope and write their own row and peak against a
    // database that takes one writer at a time, so the writes queue on the connection pool and slow everything else (a presenter's
    // move reads the same database). Writes wait for one turn at a time; whoever has it writes every write queued by then in one
    // pass, so 200 guests joining together cost a handful of transactions. Each caller still returns only once its own rows landed
    // (or its write failed), as before.
    private async Task WriteAsync(Counted counted)
    {
        // A second tab, or a count at or below the peak, has nothing to write and costs no query.
        if (!Guid.TryParse(counted.SessionId, out _) || (counted.NewGuests.Count == 0 && !counted.WritePeak))
        {
            return;
        }
        var write = new PendingWrite(counted);
        lock (_pending)
        {
            _pending.Add(write);
        }
        await _writeTurn.WaitAsync();
        try
        {
            if (!write.Done)
            {
                List<PendingWrite> batch;
                lock (_pending)
                {
                    batch = [.. _pending];
                    _pending.Clear();
                }
                await WriteBatchAsync(batch);
            }
        }
        finally
        {
            _writeTurn.Release();
        }
        if (write.Error is { } error)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(error).Throw();
        }
    }

    private async Task WriteBatchAsync(List<PendingWrite> batch)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            foreach (var session in batch.GroupBy(w => Guid.Parse(w.Counted.SessionId!)))
            {
                var sessionId = session.Key;
                // A session deleted with its deck while guests were still connected has no row to write under.
                if (!await db.AudienceSessions.AnyAsync(s => s.Id == sessionId))
                {
                    continue;
                }
                var guests = session.SelectMany(w => w.Counted.NewGuests).Distinct().ToList();
                if (guests.Count > 0)
                {
                    await InsertMissingJoinsAsync(db, sessionId, guests);
                }
                if (session.Where(w => w.Counted.WritePeak).Select(w => w.Counted.Count).DefaultIfEmpty(0).Max() is var peak and > 0)
                {
                    await db.AudienceSessions.Where(s => s.Id == sessionId && s.PeakJoined < peak).ExecuteUpdateAsync(s => s.SetProperty(x => x.PeakJoined, peak));
                }
            }
        }
        catch (Exception ex)
        {
            // The rows did not land: forget that they were written so the next join retries them.
            lock (_gate)
            {
                foreach (var counted in batch.Select(w => w.Counted))
                {
                    foreach (var guest in counted.NewGuests)
                    {
                        _recorded.Remove((counted.SessionId!, guest));
                    }
                    _peakWritten.Remove(counted.SessionId!);
                }
            }
            foreach (var write in batch)
            {
                write.Error = ex;
            }
        }
        finally
        {
            foreach (var write in batch)
            {
                write.Done = true;
            }
        }
    }

    // Inserts the AudienceJoin rows the session still lacks. Another pod may insert the same guest between the read and the
    // save (each pod's _recorded dedupe is its own), so a PK_AudienceJoins violation reads again and inserts only what is still
    // missing; the guest's row is there either way.
    private async Task InsertMissingJoinsAsync(AppDbContext db, Guid sessionId, List<string> guests)
    {
        // A guest is missing from the table for as long as no pod has inserted it, and every refusal means one more did, so the
        // loop ends within one pass per guest.
        for (var pass = 0; pass <= guests.Count; pass++)
        {
            var known = await db.AudienceJoins.AsNoTracking().Where(j => j.SessionId == sessionId && guests.Contains(j.GuestId)).Select(j => j.GuestId).ToListAsync();
            var missing = guests.Except(known).ToList();
            if (missing.Count == 0)
            {
                return;
            }
            // A guest counted when its session opened was waiting in the lobby, so JoinedAt is the time Go live ran, not the
            // time the guest joined. Measures of join time (E1c) must clamp or exclude it: it can be at or before the join
            // slide's first showing.
            var now = clock.GetUtcNow();
            db.AudienceJoins.AddRange(missing.Select(guest => new AudienceJoin { SessionId = sessionId, GuestId = guest, JoinedAt = now }));
            try
            {
                await db.SaveChangesAsync();
                return;
            }
            catch (DbUpdateException ex) when (db.IsUniqueViolation(ex, "PK_AudienceJoins"))
            {
                db.ChangeTracker.Clear();
            }
        }
    }

    private readonly SemaphoreSlim _writeTurn = new(1, 1);
    private readonly List<PendingWrite> _pending = [];

    private sealed class PendingWrite(Counted counted)
    {
        public Counted Counted { get; } = counted;

        public volatile bool Done;

        public Exception? Error;
    }

    // The seat of a connection (roster-conn:<connection id>). Chosen is the language the guest picked on this connection (null
    // until SetLanguage), Placed the slide-state group's language it is in (null until it is placed), PodId the pod that holds
    // the connection.
    private sealed record ConnectionRecord(string DeckId, string GuestId, string PodId, string? Chosen, string? Placed);

    // Count is the guests connected now, Joined every guest counted in the open session.
    private sealed record Counted(string DeckId, string? SessionId, int Count, int Joined, bool WritePeak, List<string> NewGuests);

    // One member of roster:<deck>:connections: the pod, the connection and the guest it carries. Pod and connection ids hold no
    // '|', so the guest id is whatever follows the second one.
    private sealed record Entry(string PodId, string ConnectionId, string GuestId)
    {
        public string Encoded => Encode(PodId, ConnectionId, GuestId);

        public static string Encode(string podId, string connectionId, string guestId) => $"{podId}|{connectionId}|{guestId}";

        public static Entry Decode(string member)
        {
            var parts = member.Split('|', 3);
            return new Entry(parts[0], parts[1], parts[2]);
        }
    }
}
