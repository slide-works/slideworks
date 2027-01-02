using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles.Copies;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RateLimits;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// A guest's files (SW-569 C11). A phone is the guest ids it shows: sw_guest and those its sw_files_<code> cookie remembers.
// It gets the open session's files when one of them has a seat in that session, and with no session open, those of the
// latest ended session one of them had a seat in, until FilesUntil's cut-off. Which files a session has is RoomFiles'
// answer, asked again on every call.
[RegisterPerRequest]
public class GuestFiles(
    AppDbContext db,
    IAudienceSessions sessions,
    IJoinLookupLimiter limiter,
    RoomFiles room,
    IDeckFileCopies copies,
    ILiveStore store,
    FilesCookie cookie,
    TimeProvider clock,
    ILogger<GuestFiles> logger) : IGuestFiles
{
    public const string DOWNLOAD_PATH = "/api/join/downloads/";
    public static readonly TimeSpan LINK_LIFETIME = TimeSpan.FromMinutes(10);

    public async Task<GuestFilesView> ListAsync(string code, string? language, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
    {
        var (deckId, seat) = await EnterAsync(code, request, response, cancellationToken);
        response.Headers.CacheControl = PageFileResult.CACHE_CONTROL;
        IReadOnlyList<RoomFile> files = seat is null ? [] : await room.ForSessionAsync(deckId, seat.SessionId);
        var until = files.Count > 0 && seat!.EndedAt is { } endedAt ? FilesUntil.Label(endedAt, language) : null;
        return new GuestFilesView([.. files.Select(f => new GuestFile(f.Id, f.Name, f.Kind, f.Size))], until);
    }

    public async Task<GuestFileContent> OpenAsync(string code, string fileId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
    {
        var (deckId, seat) = await EnterAsync(code, request, response, cancellationToken);
        return await ContentAsync(deckId, await FileAsync(deckId, seat, fileId), cancellationToken);
    }

    public async Task<GuestFileLink> LinkAsync(string code, string fileId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
    {
        var (deckId, seat) = await EnterAsync(code, request, response, cancellationToken);
        var file = await FileAsync(deckId, seat, fileId);
        var token = SecretTokens.New();
        db.DeckFileGuestLinks.Add(new DeckFileGuestLink
        {
            TokenHash = SecretTokens.Hash(token),
            FileId = file.Id,
            GuestId = seat!.GuestId,
            SessionId = seat.SessionId,
            ExpiresAt = clock.GetUtcNow() + LINK_LIFETIME,
        });
        await db.SaveChangesAsync(cancellationToken);
        response.Headers.CacheControl = PageFileResult.CACHE_CONTROL;
        return new GuestFileLink(DOWNLOAD_PATH + token);
    }

    public async Task<GuestFileContent> OpenLinkAsync(string token, CancellationToken cancellationToken)
    {
        var hash = SecretTokens.Hash(token);
        var link = await db.DeckFileGuestLinks.AsNoTracking().SingleOrDefaultAsync(l => l.TokenHash == hash, cancellationToken);
        if (link is null || clock.GetUtcNow() >= link.ExpiresAt)
        {
            throw DeckFileRefusals.FileNotFound();
        }
        var deckId = await db.DeckFiles.AsNoTracking().Where(f => f.Id == link.FileId).Select(f => f.DeckId).SingleAsync(cancellationToken);
        // Null for a deck in Trash.
        var found = await sessions.ForDeckAsync(deckId) ?? throw DeckFileRefusals.FileNotFound();
        var seat = await SeatAsync(found, [link.GuestId], cancellationToken);
        // A guest who has moved on to a later session takes nothing from an earlier one's link.
        var file = await FileAsync(deckId, seat?.SessionId == link.SessionId ? seat : null, link.FileId);
        return await ContentAsync(deckId, file, cancellationToken);
    }

    public Task RememberAsync(string code, string deckId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
        => KeepAsync(code, deckId, GuestsOf(code, deckId, request), response, cancellationToken);

    // What the three routes of a code share: the code's deck behind the lookup limit, the phone's seat, and its cookie.
    private async Task<(string DeckId, Seat? Seat)> EnterAsync(string code, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
    {
        var caller = CallerKey.For(request.HttpContext.Connection.RemoteIpAddress);
        var found = await sessions.FindAsync(limiter, caller, code, () => new TooManyRequestsException(GuestViews.TOO_MANY_ATTEMPTS))
            ?? throw new NotFoundException(GuestViews.NO_SESSION);
        var guests = GuestsOf(code, found.DeckId, request);
        // Before the cookie, as this may save the row that says a guest has a seat.
        var seat = await SeatAsync(found, guests, cancellationToken);
        await KeepAsync(code, found.DeckId, guests, response, cancellationToken);
        return (found.DeckId, seat);
    }

    // The ids this phone shows, the one it has now first.
    private IReadOnlyList<string> GuestsOf(string code, string deckId, HttpRequest request)
    {
        var remembered = cookie.Read(request, code, deckId);
        return GuestCookie.From(request) is { } current ? [current, .. remembered.Where(id => id != current)] : remembered;
    }

    // Only a deck with a file for the audience leaves a cookie (D10).
    private async Task KeepAsync(string code, string deckId, IReadOnlyList<string> guests, HttpResponse response, CancellationToken cancellationToken)
    {
        if (!await room.OfferedAsync(deckId))
        {
            return;
        }
        var seats = await db.AudienceJoins.AsNoTracking()
            .Where(j => guests.Contains(j.GuestId))
            .Join(db.AudienceSessions.Where(s => s.DeckId == deckId), j => j.SessionId, s => s.Id, (j, s) => new { j.GuestId, s.StartedAt })
            .ToListAsync(cancellationToken);
        var seated = seats.OrderByDescending(s => s.StartedAt).Select(s => s.GuestId).Distinct().ToList();
        cookie.Keep(response, code, deckId, seated, guests);
    }

    private async Task<Seat?> SeatAsync(AudienceSessionRef found, IReadOnlyList<string> guests, CancellationToken cancellationToken)
        => found.SessionId is { } open
            ? await OpenSeatAsync(found.DeckId, open, guests, cancellationToken)
            : await EndedSeatAsync(found.DeckId, guests, cancellationToken);

    private async Task<Seat?> OpenSeatAsync(string deckId, string open, IReadOnlyList<string> guests, CancellationToken cancellationToken)
    {
        var sessionId = Guid.Parse(open);
        var joined = await db.AudienceJoins.AsNoTracking()
            .Where(j => j.SessionId == sessionId && guests.Contains(j.GuestId))
            .Select(j => j.GuestId)
            .ToListAsync(cancellationToken);
        if (guests.FirstOrDefault(joined.Contains) is { } guest)
        {
            return new Seat(sessionId, guest, null);
        }
        // The roster counts a guest even when its row couldn't be saved. The row is saved now, as it is what says after the
        // session that the guest was there.
        var places = await AudienceRoster.PlacesAsync(store, deckId, open);
        if (guests.FirstOrDefault(places.Contains) is not { } counted)
        {
            return null;
        }
        await SaveSeatAsync(sessionId, counted, cancellationToken);
        return new Seat(sessionId, counted, null);
    }

    private async Task<Seat?> EndedSeatAsync(string deckId, IReadOnlyList<string> guests, CancellationToken cancellationToken)
    {
        var latest = await db.AudienceJoins.AsNoTracking()
            .Where(j => guests.Contains(j.GuestId))
            .Join(
                db.AudienceSessions.Where(s => s.DeckId == deckId && s.EndedAt != null),
                j => j.SessionId,
                s => s.Id,
                (j, s) => new { j.SessionId, j.GuestId, s.EndedAt })
            .OrderByDescending(s => s.EndedAt)
            .FirstOrDefaultAsync(cancellationToken);
        return latest?.EndedAt is { } endedAt && clock.GetUtcNow() < FilesUntil.CutOff(endedAt)
            ? new Seat(latest.SessionId, latest.GuestId, endedAt)
            : null;
    }

    private async Task SaveSeatAsync(Guid sessionId, string guestId, CancellationToken cancellationToken)
    {
        var row = db.AudienceJoins.Add(new AudienceJoin { SessionId = sessionId, GuestId = guestId, JoinedAt = clock.GetUtcNow() });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException e)
        {
            row.State = EntityState.Detached;
            // The roster, or the phone's other request, may have saved it first. Any other failure is logged and the guest
            // still has the seat: the roster counted it.
            if (!await db.AudienceJoins.AsNoTracking().AnyAsync(j => j.SessionId == sessionId && j.GuestId == guestId, cancellationToken))
            {
                LogUnsavedSeat(sessionId, e.GetType().Name);
            }
        }
    }

    // Not the exception itself: its message can hold the guest's id.
    private void LogUnsavedSeat(Guid sessionId, string exceptionType)
        => logger.LogWarning("Couldn't save a seat in audience session {SessionId} ({ExceptionType})", sessionId, exceptionType);

    private async Task<RoomFile> FileAsync(string deckId, Seat? seat, string fileId)
        => (seat is null ? null : (await room.ForSessionAsync(deckId, seat.SessionId)).SingleOrDefault(f => f.Id == fileId))
            ?? throw DeckFileRefusals.FileNotFound();

    private async Task<GuestFileContent> ContentAsync(string deckId, RoomFile file, CancellationToken cancellationToken)
        => new(file.Name, file.VersionId, await copies.OpenAsync(deckId, file.VersionId, cancellationToken));

    // EndedAt is null while the session is open.
    private sealed record Seat(Guid SessionId, string GuestId, DateTimeOffset? EndedAt);
}
