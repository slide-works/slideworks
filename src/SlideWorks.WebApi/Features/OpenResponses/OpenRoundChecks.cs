using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The checks a guest's submit passes before anything is written: the round it was typed against is the open one and the
// phone saw its latest revision, and the text keeps OpenTextRules. Every refusal here is 409 with its error code; only a
// body that is not JSON is the framework's 400.
public static class OpenRoundChecks
{
    public const string STALE = "stale";
    public const string WRONG_PHASE = "wrong_phase";

    public const string TOO_LATE = "too_late";

    // An answer counts when its request arrived at or before the round's ClosesAt; when it commits doesn't matter. One that
    // arrived later is refused whether the round has closed yet or not. A round closed by hand before then did not run out.
    public static async Task RequireInTimeAsync(AppDbContext db, Guid sessionId, string? round, DateTimeOffset arrived, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(round, out var asked))
        {
            return;
        }
        var times = await db.OpenRounds.AsNoTracking()
            .Where(r => r.Id == asked && r.SessionId == sessionId)
            .Select(r => new { r.ClosesAt, r.ClosedAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (times is { ClosesAt: { } end } && arrived > end && (times.ClosedAt is null || times.ClosedAt >= end))
        {
            throw new ConflictException(TOO_LATE);
        }
    }

    public static void RequireCurrent(GuestResponseView view, string round, int revision)
    {
        if (view.Phase != OpenResponsePhase.Open)
        {
            throw new ConflictException(WRONG_PHASE);
        }
        if (view.Round != round || view.Revision != revision)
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
