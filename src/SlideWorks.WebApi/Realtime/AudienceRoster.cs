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
// guest), roster:<deck>:<generation>:joined, roster:<deck>:closed, roster-session:<deck> (the open session and its generation)
// and roster-conn:<connection> (its seat). Open, close, seeding a session and the revision read of the joined count run under
// lock roster:<deck>. Join, leave and the reads of seats and counts take no lock: each is a compare-and-set or a set operation,
// and a read accepts a member only while the connection's seat still names it.
//
// Two rules keep a holder whose lease lapsed from damaging newer state (C5). Each open session has a generation (ILiveSeq),
// held in the marker and in the key of the joined set, so a stale opener or closer only touches keys of an old generation,
// which the TTL removes, and the joined count of a newer session is never reached through it. A connection's seat is only
// ever replaced or ended by compare-and-set (a leave writes a tombstone), and a connections-set member counts only while the
// connection's seat still names the same deck, pod and guest, so a stale join's late member is a ghost that a read ignores
// and removes. A read also drops the connections of a pod that no longer heartbeats (ILivePods). Pod-local: the _recorded
// dedupe and the write batching.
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
    ILiveSeq seq,
    ILivePods pods,
    TimeProvider clock,
    ILogger<AudienceRoster> log) : IAudienceRoster
{
    private const string CONNECTIONS = "connections";
    private const string JOINED = "joined";
    private const string AUDIENCE_SEQ = "audience";
    private static readonly TimeSpan _tombstoneTtl = TimeSpan.FromMinutes(10);
    private const string CLOSED = "closed";
    private const int SEAT_ATTEMPTS = 8;

    private readonly Lock _gate = new();

    // Guests whose row this process has saved (or seen saved) for a session, so a reconnect costs no query. A guest is added
    // only once the row is in the table, so a join never takes a row that is still being written for done (SW-1806). After a
    // restart the table decides.
    private readonly HashSet<(string SessionId, string GuestId)> _recorded = [];

    // The highest count written to a session's PeakJoined by this process; the update itself only ever raises the column.
    private readonly Dictionary<string, int> _peakWritten = new(StringComparer.Ordinal);

    // Join and leave take no lock (SW-1188 scale): every step is atomic on its own (a compare-and-set of the connection's seat, a
    // set add or remove), and a reader accepts a member only while the seat still names it, so an interleaving leaves at worst a
    // ghost member that reads ignore and prune. The deck's lock stays for open, close, seeding a session and the revision read.
    public async Task<int> JoinAsync(string deckId, string? sessionId, string guestId, string connectionId)
    {
        var key = LiveKeys.RosterConnection(connectionId);
        ConnectionRecord? previous = null;
        var seated = false;
        for (var attempt = 1; attempt <= SEAT_ATTEMPTS; attempt++)
        {
            var raw = await store.GetAsync<ConnectionRecord>(key);
            previous = SeatOf(raw)?.Value;
            // A connection that joins the same deck again keeps the slide-state group it is in, so the next placement can take
            // it out of that group; its pick is dropped, because JoinAudience reads in the primary language (SW-883 D11).
            var record = new ConnectionRecord(deckId, guestId, pods.Id, null, previous?.DeckId == deckId ? previous.Placed : null);
            // The seat is replaced on the version read (a tombstone has one too), so a leave or a second join of this connection
            // that wrote first is seen, not overwritten.
            if (await store.CompareAndSetAsync(key, raw?.Version ?? 0, record, LiveKeys.AreaTtl))
            {
                seated = true;
                break;
            }
            previous = null;
        }
        if (!seated)
        {
            throw new LiveUnavailableException($"The seat of connection {connectionId} changed {SEAT_ATTEMPTS} times while it joined", null);
        }
        var member = Entry.Encode(pods.Id, connectionId, guestId);
        if (previous != null && Entry.Encode(previous.PodId, connectionId, previous.GuestId) != member)
        {
            await RemoveEntryAsync(connectionId, previous);
        }
        await store.SetAddAsync(LiveKeys.Roster(deckId, CONNECTIONS), member, LiveKeys.AreaTtl);
        // The marker is read after the member is in the set: an open that commits later finds the member, one that committed
        // earlier is seen here. Only OpenedAsync and ClosedAsync decide the deck's session. A join may seed it when the roster has
        // none (the first join after a restart), but a null from the hub never clears it, a session id that differs from the open
        // one is ignored, and a session ClosedAsync closed never comes back: the join carries what the hub read before it ran.
        var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
        var seeded = OpenSessionOf(marker) == null && sessionId != null && await SeedAsync(deckId, sessionId);
        // A marker read before the session opened says nothing about it: another join or Go live may have opened it since, so
        // it is read again.
        var counted = await CountedAsync(deckId, addEveryGuest: seeded, guestId, OpenSessionOf(marker) == null ? null : marker);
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
            // Ended as a compare-and-set on the version read, so a seat that was replaced since (the connection rejoined, perhaps
            // on another deck) is read again and that one is ended: no entry of the connection is left behind.
            var raw = await store.GetAsync<ConnectionRecord>(key);
            if (SeatOf(raw)?.Value is not { } current)
            {
                return null;
            }
            if (!await store.CompareAndSetAsync(key, raw!.Version, Tombstone, _tombstoneTtl))
            {
                continue;
            }
            await RemoveEntryAsync(connectionId, current);
            // A join of this connection between the tombstone and the remove added the same member back, and the remove took it:
            // put it back, its seat is live.
            if (SeatOf(await store.GetAsync<ConnectionRecord>(key))?.Value is { } rejoined
                && Entry.Encode(rejoined.PodId, connectionId, rejoined.GuestId) == Entry.Encode(current.PodId, connectionId, current.GuestId)
                && rejoined.DeckId == current.DeckId)
            {
                await store.SetAddAsync(LiveKeys.Roster(rejoined.DeckId, CONNECTIONS), Entry.Encode(rejoined.PodId, connectionId, rejoined.GuestId), LiveKeys.AreaTtl);
            }
            var marker = await store.GetAsync<string>(LiveKeys.RosterSession(current.DeckId));
            var sessionId = OpenSessionOf(marker);
            var joined = GenerationOf(marker) is { } generation ? (int)await store.SetCountAsync(JoinedKey(current.DeckId, generation)) : 0;
            // Two last tabs closing at once: each ended its own seat before counting, so the later count sees none of them.
            var remaining = DistinctGuests(await LiveEntriesAsync(current.DeckId));
            if (sessionId != null && remaining == 0)
            {
                await ForgetIfSessionGoneAsync(current.DeckId, sessionId);
            }
            // A lobby or ended connection leaves quietly: there is no count for the owner to hear. A live one leaves the joined
            // count as it was (SW-628).
            return sessionId == null ? null : new RosterLeave(current.DeckId, sessionId, joined);
        }
    }

    public async Task<string?> DeckOfAsync(string connectionId)
        => SeatOf(await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(connectionId)))?.Value.DeckId;

    // The pick lands on whatever deck the connection is on; only a placement is bound to the deck it was computed for.
    public async Task ChooseAsync(string connectionId, string language)
        => await UpdateSeatAsync(connectionId, null, record => record with { Chosen = language });

    // Listening is kept on the seat itself, so a leave (tombstone) or a new join (a fresh record) clears it, on any pod.
    public async Task ListenAsync(string connectionId, bool listening)
        => await UpdateSeatAsync(connectionId, null, record => record with { Listening = listening });

    public async Task<AudienceSeat?> ReadSeatAsync(string connectionId)
        => SeatOf(await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(connectionId)))?.Value is { } record
            ? new AudienceSeat(connectionId, record.Chosen, record.Placed)
            : null;

    public async Task<AudienceSeat?> PlaceAsync(string connectionId, string language, string deckId)
    {
        var before = await UpdateSeatAsync(connectionId, deckId, record => record with { Placed = language });
        return before == null ? null : new AudienceSeat(connectionId, before.Chosen, before.Placed);
    }

    // Read from the seats whose members are valid, so every seat returned is one of this deck. No lock: a seat read is one value.
    public async Task<IReadOnlyList<AudienceSeat>> SeatsAsync(string deckId)
        => [.. (await LiveSeatsAsync(deckId)).Select(seat => new AudienceSeat(seat.Entry.ConnectionId, seat.Record.Chosen, seat.Record.Placed))];

    public async Task<int> CountAsync(string sessionId)
    {
        if (await OpenDeckOfAsync(sessionId) is not { } deckId)
        {
            return 0;
        }
        var count = DistinctGuests(await LiveEntriesAsync(deckId));
        // The session may have closed, or another opened, while the members were read: the count is only the session's own.
        return await OpenSessionAsync(store, deckId) == sessionId ? count : 0;
    }

    public async Task<int> JoinedAsync(string sessionId) => await ReadJoinedCountAsync(sessionId) ?? 0;

    // The marker is revalidated and the set read under the deck's lock, and the revision is taken in the same turn, so a count
    // read later by any pod carries a higher revision than one read earlier (the owner's screen discards a lower one). Only the
    // readers exclude each other: a join adds to a set that only grows, so a later read is never lower.
    public async Task<JoinedReading?> ReadJoinedAsync(string sessionId)
    {
        if (await OpenDeckOfAsync(sessionId) is not { } deckId)
        {
            return null;
        }
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            return await ReadJoinedCountAsync(sessionId) is { } count ? new JoinedReading(count, await seq.NextAsync(AUDIENCE_SEQ)) : null;
        }
    }

    // The open session's joined count from the generation's set, or null when the session is not the deck's open one.
    private async Task<int?> ReadJoinedCountAsync(string sessionId)
    {
        if (await OpenDeckOfAsync(sessionId) is not { } deckId)
        {
            return null;
        }
        var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
        if (OpenSessionOf(marker) != sessionId || GenerationOf(marker) is not { } generation)
        {
            return null;
        }
        return (int)await store.SetCountAsync(JoinedKey(deckId, generation));
    }


    // A guest with two tabs in one language counts once there, and once in each language its tabs read in. A connection not
    // placed yet (a join between the roster and the group) is not counted. Read from the live seats, so every pod's guests count;
    // like CountAsync, a read that finds no open session, or a session that changed while the seats were read, counts nothing.
    public async Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deckId)
    {
        if (await OpenSessionAsync(store, deckId) is not { } sessionId)
        {
            return [];
        }
        var seats = await LiveSeatsAsync(deckId);
        if (await OpenSessionAsync(store, deckId) != sessionId)
        {
            return [];
        }
        return [.. seats
            .Where(seat => seat.Record.Placed != null)
            .GroupBy(seat => seat.Record.Placed!, StringComparer.Ordinal)
            .Select(placed => new ReadingInCount(
                placed.Key,
                placed.Select(seat => seat.Entry.GuestId).Distinct(StringComparer.Ordinal).Count(),
                placed.Where(seat => seat.Record.Listening).Select(seat => seat.Entry.GuestId).Distinct(StringComparer.Ordinal).Count()))];
    }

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
            counted = await CountedAsync(deckId, addEveryGuest: true, null, null);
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

    // Applies the change to the connection's seat as a compare-and-set, so a pick and a placement made together both land. When
    // a deck is given, the seat must still be on it: a placement computed for one deck never lands on a connection that moved.
    // Returns the seat as it was, or null for a connection on no roster (or not on that deck).
    private async Task<ConnectionRecord?> UpdateSeatAsync(string connectionId, string? deckId, Func<ConnectionRecord, ConnectionRecord> change)
    {
        var key = LiveKeys.RosterConnection(connectionId);
        for (var attempt = 0; attempt < SEAT_ATTEMPTS; attempt++)
        {
            if (SeatOf(await store.GetAsync<ConnectionRecord>(key)) is not { } current || (deckId != null && current.Value.DeckId != deckId))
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

    // The guests with a place on the roster of this session, the deck's open one: each was counted in it, whether or not its
    // AudienceJoins row could be saved (SW-569 C11). None when the session isn't the open one.
    public static async Task<IReadOnlyCollection<string>> PlacesAsync(ILiveStore store, string deckId, string sessionId)
    {
        var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
        return OpenSessionOf(marker) == sessionId && GenerationOf(marker) is { } generation
            ? await store.SetMembersAsync(JoinedKey(deckId, generation))
            : [];
    }

    // The marker is "<generation>:<session id>"; a closed deck's is "<generation>:". Session ids hold no ':'.
    private static string? OpenSessionOf(LiveValue<string>? marker)
        => marker?.Value.IndexOf(':') is >= 0 and var colon && marker.Value.Length > colon + 1 ? marker.Value[(colon + 1)..] : null;

    private static long? GenerationOf(LiveValue<string>? marker)
        => marker?.Value.IndexOf(':') is >= 0 and var colon && long.TryParse(marker.Value.AsSpan(0, colon), out var generation) ? generation : null;

    private static string MarkerOf(long generation, string sessionId) => $"{generation}:{sessionId}";

    private static string JoinedKey(string deckId, long generation) => LiveKeys.Roster(deckId, $"{generation}:{JOINED}");

    // The connection's seat, or null when it has none: a leave replaces it with a tombstone, which keeps the key's version.
    private static LiveValue<ConnectionRecord>? SeatOf(LiveValue<ConnectionRecord>? raw) => raw is { Value.DeckId.Length: > 0 } ? raw : null;

    private static readonly ConnectionRecord Tombstone = new(string.Empty, string.Empty, string.Empty, null, null);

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

    // A join found no open session: take the deck's lock and open the given one, unless a session opened or the given one closed
    // meanwhile. True when this call opened it.
    private async Task<bool> SeedAsync(string deckId, string sessionId)
    {
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
            if (OpenSessionOf(marker) != null || sessionId == (await store.GetAsync<string>(LiveKeys.Roster(deckId, CLOSED)))?.Value)
            {
                return false;
            }
            await OpenLockedAsync(deckId, sessionId, marker);
            return true;
        }
    }

    // Opens the session under a new generation, so its joined set starts empty without anything being deleted (D22): a holder
    // that still works on the previous generation reaches only that generation's keys. The marker is the value read by the
    // caller under the lock.
    private async Task OpenLockedAsync(string deckId, string sessionId, LiveValue<string>? marker)
    {
        await CommitAsync(LiveKeys.RosterSession(deckId), marker?.Version ?? 0, MarkerOf(await seq.NextAsync(AUDIENCE_SEQ), sessionId));
        await store.SetAsync(ReverseKey(sessionId), deckId, LiveKeys.AreaTtl);
        lock (_gate)
        {
            _peakWritten.Remove(sessionId);
        }
    }

    // Closes the deck's open session and remembers the given one as closed. The joined set of the generation is left to its TTL:
    // nothing reads it once the marker has no session.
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
            await CommitAsync(LiveKeys.RosterSession(deckId), marker.Version, $"{GenerationOf(marker) ?? 0}:");
        }
    }

    // Takes the connection's entry out of its deck's set; the caller replaces or deletes the connection's own record.
    private async Task RemoveEntryAsync(string connectionId, ConnectionRecord connection)
        => await store.SetRemoveAsync(LiveKeys.Roster(connection.DeckId, CONNECTIONS), Entry.Encode(connection.PodId, connectionId, connection.GuestId));

    private static int DistinctGuests(IReadOnlyList<Entry> entries) => entries.Select(e => e.GuestId).Distinct(StringComparer.Ordinal).Count();

    private async Task<IReadOnlyList<Entry>> LiveEntriesAsync(string deckId)
        => [.. (await LiveSeatsAsync(deckId)).Select(seat => seat.Entry)];

    // The connections of the deck that are really on it: the pod still heartbeats (ILivePods) and the connection's seat still
    // names this deck, pod and guest. Members that are not are removed from the roster without the deck lock, so a read or a
    // join never waits on it because a stale member exists: each removal is one command, and a member whose connection
    // rejoined meanwhile is put back (PruneAsync).
    private async Task<IReadOnlyList<LiveSeat>> LiveSeatsAsync(string deckId)
    {
        var (alive, dead) = await ReadSeatsAsync(deckId);
        if (dead.Count > 0)
        {
            await PruneAsync(deckId, dead);
        }
        return alive;
    }

    private async Task<(List<LiveSeat> Alive, List<LiveSeat> Dead)> ReadSeatsAsync(string deckId)
    {
        var entries = (await store.SetMembersAsync(LiveKeys.Roster(deckId, CONNECTIONS))).Select(Entry.Decode).ToList();
        if (entries.Count == 0)
        {
            return ([], []);
        }
        var alivePods = await pods.AliveAsync([.. entries.Select(e => e.PodId).Distinct(StringComparer.Ordinal)]);
        var seats = await Task.WhenAll(entries.Select(async entry =>
        {
            var raw = SeatOf(await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(entry.ConnectionId)));
            var onDeck = raw?.Value is { } r && r.DeckId == deckId && r.PodId == entry.PodId && r.GuestId == entry.GuestId && alivePods.Contains(entry.PodId);
            return (Seat: new LiveSeat(entry, raw?.Value ?? Tombstone, raw?.Version ?? 0), OnDeck: onDeck);
        }));
        return ([.. seats.Where(s => s.OnDeck).Select(s => s.Seat)], [.. seats.Where(s => !s.OnDeck).Select(s => s.Seat)]);
    }

    // Removes the members that are not live, with no lock. After a member is removed its seat is read again: a connection that
    // rejoined between the read and the removal wrote a seat that now matches the member, and its own add may have come before
    // the removal, so the member is put back. A join that adds after the removal needs nothing. The seat of a dead pod's
    // connection is ended too, but only as a compare-and-set on the version read, and only when it still names that connection's
    // entry (a ghost's seat belongs to the deck it moved to).
    private async Task PruneAsync(string deckId, List<LiveSeat> dead)
    {
        var members = LiveKeys.Roster(deckId, CONNECTIONS);
        foreach (var seat in dead)
        {
            await store.SetRemoveAsync(members, seat.Entry.Encoded);
            var now = SeatOf(await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(seat.Entry.ConnectionId)));
            if (now?.Value is { } record && record.DeckId == deckId && record.PodId == seat.Entry.PodId && record.GuestId == seat.Entry.GuestId
                && (await pods.AliveAsync([seat.Entry.PodId])).Contains(seat.Entry.PodId))
            {
                await store.SetAddAsync(members, seat.Entry.Encoded, LiveKeys.AreaTtl);
            }
            else if (seat.Version != 0 && seat.Record.DeckId == deckId && seat.Record.PodId == seat.Entry.PodId && seat.Record.GuestId == seat.Entry.GuestId)
            {
                await store.CompareAndSetAsync(LiveKeys.RosterConnection(seat.Entry.ConnectionId), seat.Version, Tombstone, _tombstoneTtl);
            }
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
            var marker = await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
            if (OpenSessionOf(marker) != sessionId || GenerationOf(marker) is not { } generation)
            {
                return null;
            }
            foreach (var guest in known)
            {
                await store.SetAddAsync(JoinedKey(deckId, generation), guest, LiveKeys.AreaTtl);
            }
            return (int)await store.SetCountAsync(JoinedKey(deckId, generation));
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
                && DistinctGuests(await LiveEntriesAsync(deckId)) == 0)
            {
                await CloseLockedAsync(deckId, sessionId);
            }
        }
    }

    // The guests of the deck's open session that have no saved row yet, the joiner among them until its row is saved.
    // The peak is written only when the count passes the last one written for the session. The joiner (or every guest, when a
    // session has just opened) is added to the joined set: a guest joining later is added by its own join.
    private async Task<Counted> CountedAsync(string deckId, bool addEveryGuest, string? joiner, LiveValue<string>? readMarker)
    {
        var guests = (await LiveEntriesAsync(deckId)).Select(e => e.GuestId).Distinct(StringComparer.Ordinal).ToList();
        // One read of the marker gives the session and its generation, so every key below belongs to the same session. A marker
        // the caller read after its member was added is as good as a new one.
        var marker = readMarker ?? await store.GetAsync<string>(LiveKeys.RosterSession(deckId));
        if (OpenSessionOf(marker) is not { } sessionId || GenerationOf(marker) is not { } generation)
        {
            return new Counted(deckId, null, guests.Count, 0, false, []);
        }
        foreach (var guest in addEveryGuest ? guests : guests.Where(g => g == joiner))
        {
            await store.SetAddAsync(JoinedKey(deckId, generation), guest, LiveKeys.AreaTtl);
        }
        var joined = (int)await store.SetCountAsync(JoinedKey(deckId, generation));
        lock (_gate)
        {
            var fresh = guests.Where(guest => !_recorded.Contains((sessionId, guest))).ToList();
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
    // pass, so 200 guests joining together cost a handful of transactions. Each caller returns only once the rows it asked for,
    // its own guest's among them, are saved (or its write failed), whether it or another caller saved them.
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
                var key = session.First().Counted.SessionId!;
                List<string> guests;
                lock (_gate)
                {
                    // An earlier batch may have saved a guest since this write was queued.
                    guests = [.. session.SelectMany(w => w.Counted.NewGuests).Distinct().Where(guest => !_recorded.Contains((key, guest)))];
                }
                var peak = session.Where(w => w.Counted.WritePeak).Select(w => w.Counted.Count).DefaultIfEmpty(0).Max();
                if (guests.Count == 0 && peak == 0)
                {
                    continue;
                }
                // A session deleted with its deck while guests were still connected has no row to write under.
                if (!await db.AudienceSessions.AnyAsync(s => s.Id == sessionId))
                {
                    continue;
                }
                if (guests.Count > 0)
                {
                    await InsertMissingJoinsAsync(db, sessionId, guests);
                    lock (_gate)
                    {
                        _recorded.UnionWith(guests.Select(guest => (key, guest)));
                    }
                }
                if (peak > 0)
                {
                    await db.AudienceSessions.Where(s => s.Id == sessionId && s.PeakJoined < peak).ExecuteUpdateAsync(s => s.SetProperty(x => x.PeakJoined, peak));
                }
            }
        }
        catch (Exception ex)
        {
            // Rows that did not land were never marked as saved, so the next write that carries them retries them. The peak is
            // forgotten so it is written again too.
            lock (_gate)
            {
                foreach (var counted in batch.Select(w => w.Counted))
                {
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
    private sealed record ConnectionRecord(string DeckId, string GuestId, string PodId, string? Chosen, string? Placed, bool Listening = false);

    // Count is the guests connected now, Joined every guest counted in the open session.
    private sealed record LiveSeat(Entry Entry, ConnectionRecord Record, long Version);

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
