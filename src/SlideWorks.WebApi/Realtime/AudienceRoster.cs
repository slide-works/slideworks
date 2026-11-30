using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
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
        Counted counted;
        var seeded = false;
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(deckId)))
        {
            // A connection that joins the same deck again keeps the slide-state group it is in, so the next placement can take
            // it out of that group; its pick is dropped, because JoinAudience reads in the primary language (SW-883 D11).
            string? placed = null;
            if ((await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(connectionId)))?.Value is { } existing)
            {
                placed = existing.DeckId == deckId ? existing.Placed : null;
                await RemoveLockedAsync(connectionId, existing);
            }
            var record = new ConnectionRecord(deckId, guestId, pods.Id, null, placed);
            await store.SetAsync(LiveKeys.RosterConnection(connectionId), record, LiveKeys.AreaTtl);
            await store.SetAddAsync(LiveKeys.Roster(deckId, CONNECTIONS), Entry.Encode(pods.Id, connectionId, guestId), LiveKeys.AreaTtl);
            // Only OpenedAsync and ClosedAsync decide the deck's session. A join may seed it when the roster has none (the first
            // join after a restart), but a null from the hub never clears it, a session id that differs from the open one is
            // ignored, and a session ClosedAsync closed never comes back: the join carries what the hub read before it ran.
            var open = (await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value;
            if (open == null && sessionId != null && sessionId != (await store.GetAsync<string>(LiveKeys.Roster(deckId, CLOSED)))?.Value)
            {
                await OpenLockedAsync(deckId, sessionId);
                seeded = true;
            }
            counted = await CountedLockedAsync(deckId, addEveryGuest: seeded, guestId);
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
        if ((await store.GetAsync<ConnectionRecord>(LiveKeys.RosterConnection(connectionId)))?.Value is not { } found)
        {
            return null;
        }
        string? sessionId;
        int remaining;
        int joined;
        await using (await locks.AcquireAsync(LiveKeys.RosterLock(found.DeckId)))
        {
            // Another pod's pruning, or this connection's own earlier leave, may have removed it while we waited.
            if (!await store.DeleteAsync(LiveKeys.RosterConnection(connectionId)))
            {
                return null;
            }
            sessionId = (await store.GetAsync<string>(LiveKeys.RosterSession(found.DeckId)))?.Value;
            joined = (int)await store.SetCountAsync(LiveKeys.Roster(found.DeckId, JOINED));
            await store.SetRemoveAsync(LiveKeys.Roster(found.DeckId, CONNECTIONS), Entry.Encode(found.PodId, connectionId, found.GuestId));
            remaining = DistinctGuests(await LiveEntriesAsync(found.DeckId, underLock: true));
        }
        if (sessionId != null && remaining == 0)
        {
            await ForgetIfSessionGoneAsync(found.DeckId, sessionId);
        }
        // A lobby or ended connection leaves quietly: there is no count for the owner to hear. A live one leaves the joined
        // count as it was (SW-628).
        return sessionId == null ? null : new RosterLeave(found.DeckId, sessionId, joined);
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
            var previous = (await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value;
            if (previous != null && previous != sessionId)
            {
                ForgetRecorded(previous);
                await store.DeleteAsync(LiveKeys.RosterSession(previous));
            }
            await OpenLockedAsync(deckId, sessionId);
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
        var deckId = (await store.GetAsync<string>(LiveKeys.RosterSession(sessionId)))?.Value;
        if (deckId == null)
        {
            return null;
        }
        return (await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value == sessionId ? deckId : null;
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

    // Opens the session: the joined set starts empty and the peak written starts again (D22).
    private async Task OpenLockedAsync(string deckId, string sessionId)
    {
        await store.SetAsync(LiveKeys.RosterSession(deckId), sessionId, LiveKeys.AreaTtl);
        await store.SetAsync(LiveKeys.RosterSession(sessionId), deckId, LiveKeys.AreaTtl);
        await store.DeleteAsync(LiveKeys.Roster(deckId, JOINED));
        lock (_gate)
        {
            _peakWritten.Remove(sessionId);
        }
    }

    // Closes the deck's open session and remembers the given one as closed.
    private async Task CloseLockedAsync(string deckId, string sessionId)
    {
        var open = (await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value;
        foreach (var id in new[] { open, sessionId }.OfType<string>().Distinct())
        {
            ForgetRecorded(id);
            await store.DeleteAsync(LiveKeys.RosterSession(id));
        }
        await store.SetAsync(LiveKeys.Roster(deckId, CLOSED), sessionId, LiveKeys.AreaTtl);
        await store.DeleteAsync(LiveKeys.RosterSession(deckId));
        await store.DeleteAsync(LiveKeys.Roster(deckId, JOINED));
    }

    private async Task RemoveLockedAsync(string connectionId, ConnectionRecord connection)
    {
        await store.DeleteAsync(LiveKeys.RosterConnection(connectionId));
        await store.SetRemoveAsync(LiveKeys.Roster(connection.DeckId, CONNECTIONS), Entry.Encode(connection.PodId, connectionId, connection.GuestId));
    }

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
            if ((await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value != sessionId)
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
            if ((await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value == sessionId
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
        if ((await store.GetAsync<string>(LiveKeys.RosterSession(deckId)))?.Value is not { } sessionId)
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
                    var known = await db.AudienceJoins.Where(j => j.SessionId == sessionId && guests.Contains(j.GuestId)).Select(j => j.GuestId).ToListAsync();
                    // A guest counted when its session opened was waiting in the lobby, so JoinedAt is the time Go live ran, not the
                    // time the guest joined. Measures of join time (E1c) must clamp or exclude it: it can be at or before the join
                    // slide's first showing.
                    var now = clock.GetUtcNow();
                    db.AudienceJoins.AddRange(guests.Except(known).Select(guest => new AudienceJoin { SessionId = sessionId, GuestId = guest, JoinedAt = now }));
                    await db.SaveChangesAsync();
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
