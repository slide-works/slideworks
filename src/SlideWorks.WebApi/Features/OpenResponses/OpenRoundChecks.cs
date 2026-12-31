using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The checks a guest's submit passes before anything is written: the round it was typed against is the open one and, on a
// round without a limit, the phone saw its latest revision, and the text keeps OpenTextRules. Every refusal here is 409 with its error code; only a
// body that is not JSON is the framework's 400.
public static class OpenRoundChecks
{
    public const string STALE = "stale";
    public const string WRONG_PHASE = "wrong_phase";

    public const string TOO_LATE = "too_late";

    // An answer counts when its request arrived at or before the round's ClosesAt; when it commits doesn't matter. One that
    // arrived later is refused whether the round has closed yet or not. A round closed by hand before then did not run out.
    // Added time may be on its way to the row, so an open round's answer is only refused after reading it again under the
    // deck's lock, which waits for that write.
    public static async Task RequireInTimeAsync(AppDbContext db, string deckId, Guid sessionId, string? round, DateTimeOffset arrived, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(round, out var asked))
        {
            return;
        }
        var (late, open) = await ReadAsync();
        if (late && open)
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.LockAsync(OpenResponseControls.RoundLock(deckId), cancellationToken);
            (late, _) = await ReadAsync();
        }
        if (late)
        {
            throw new ConflictException(TOO_LATE);
        }

        async Task<(bool Late, bool Open)> ReadAsync()
        {
            var times = await db.OpenRounds.AsNoTracking()
                .Where(r => r.Id == asked && r.SessionId == sessionId)
                .Select(r => new { r.ClosesAt, r.ClosedAt })
                .SingleOrDefaultAsync(cancellationToken);
            return times is { ClosesAt: { } end } && arrived > end && (times.ClosedAt is null || times.ClosedAt >= end)
                ? (true, times.ClosedAt is null)
                : (false, false);
        }
    }

    // A round takes an answer while it is open. One that its own time closed still takes an answer that arrived in time,
    // since a busy room's answers wait for the deck's lock and when they commit doesn't matter. A round closed by hand
    // before its end takes none.
    public static bool RanOutAfter(DateTimeOffset? closesAt, DateTimeOffset? closedAt, DateTimeOffset arrived)
        => closesAt is { } end && arrived <= end && closedAt >= end;

    // Whether the round a phone names is one of this slide's that RanOutAfter the answer arrived. Such a send is not held
    // to the slide's current round: that may be closed, or a newer one. Takes OpenQuestions.OnSlideAsync's answer: a quick
    // poll's rounds have no limit, so none runs out.
    public static async Task<bool> NamedRoundTimedOutAsync(
        AppDbContext db, OpenQuestionAt? onSlide, OpenResponseKind kind, Guid sessionId, string? round, DateTimeOffset arrived, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(round, out var asked) || onSlide?.ResponseId is not { } responseId)
        {
            return false;
        }
        var times = await (
            from r in db.OpenRounds.AsNoTracking()
            join response in db.OpenResponses on r.OpenResponseId equals response.Id
            where r.Id == asked && r.SessionId == sessionId && response.Id == responseId && response.Kind == kind
            select new { r.ClosesAt, r.ClosedAt }).SingleOrDefaultAsync(cancellationToken);
        return times != null && RanOutAfter(times.ClosesAt, times.ClosedAt, arrived);
    }

    // The same rule on the row read under the deck's lock, before the answer is written. A closed round takes it only while
    // the session is still live.
    public static async Task RequireStorableAsync(IAudienceSessions sessions, string deckId, OpenRound round, DateTimeOffset arrived)
    {
        if (round.OpenedAt != null && round.ClosedAt == null)
        {
            return;
        }
        if (!RanOutAfter(round.ClosesAt, round.ClosedAt, arrived)
            || await sessions.ForDeckAsync(deckId) is not { Phase: AudiencePhase.Live, SessionId: { } live }
            || Guid.Parse(live) != round.SessionId)
        {
            throw new ConflictException(WRONG_PHASE);
        }
    }

    // Whether the round a phone or a screen names is a quick poll's (SW-619 C11), of this deck and, when one is given, of
    // this session: null when it isn't, else whether that quick poll is dismissed. A round never changes its quick poll,
    // and a dismissed one stays so.
    public static async Task<bool?> QuickRoundDismissedAsync(AppDbContext db, string deckId, Guid? sessionId, string? round, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(round, out var asked))
        {
            return null;
        }
        return await (
            from r in db.OpenRounds.AsNoTracking()
            join response in db.OpenResponses on r.OpenResponseId equals response.Id
            join quick in db.QuickPolls on response.QuickPollId equals quick.Id
            where r.Id == asked && response.DeckId == deckId && (sessionId == null || r.SessionId == sessionId)
            select (bool?)(quick.DismissedAt != null)).SingleOrDefaultAsync(cancellationToken);
    }

    // With a limit the revision isn't compared: every stored answer raises it, so of two phones answering in the last second
    // one would be refused and be too late when it sent again. A quick poll's round counts as limited (SW-619 C11), since a phone
    // doesn't send again by itself. The round's id still ties the answer to its round.
    public static void RequireCurrent(GuestResponseView view, string round, int revision, bool limited)
    {
        if (view.Phase != OpenResponsePhase.Open)
        {
            throw new ConflictException(WRONG_PHASE);
        }
        if (view.Round != round || (!limited && view.Revision != revision))
        {
            throw new ConflictException(STALE);
        }
    }

    public static void RequireValid(string? broken)
    {
        if (broken is not null)
        {
            throw new ConflictException(broken);
        }
    }
}
