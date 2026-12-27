using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Features.Quiz;

// The one read of a session's unclosed quiz round, for running the quiz, editing it and taking answers.
[RegisterPerRequest]
public class QuizRoundRows(AppDbContext db)
{
    // The session's one quiz round without ClosedAt, scheduled (OpenedAt null) or open, or null. Tracked, as
    // PollRows.OpenRoundAsync's. It goes by the session, never by a slide, so it finds the round of a deleted or broken one.
    public Task<PollRound?> UnclosedAsync(Guid sessionId)
        => db.PollRounds.SingleOrDefaultAsync(r => r.SessionId == sessionId && r.Kind == PollKind.Quiz && r.ClosedAt == null);
}
