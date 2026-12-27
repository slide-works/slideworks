using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Quiz;

// What the two writers of names share, QuizPlayers and QuizNaming: which failures are a clash, and telling the room.
[RegisterPerRequest]
public class QuizNameWrites(AppDbContext db, IQuizChanges changes, IQuizNameGate gate)
{
    // Another writer has the name, or has made this guest's row.
    public bool IsClash(DbUpdateException error)
        => db.IsUniqueViolation(error, "IX_QuizPlayers_SessionId_NameKey") || db.IsUniqueViolation(error, "IX_QuizPlayers_SessionId_GuestId");

    // Tells the room of committed names: raises the session's current runs and marks their slides. Each run is raised in a
    // statement, and so a transaction, of its own: a writer that held one run row while it waited for another would deadlock
    // on Postgres with the next name, or with an arrival that leaves one quiz for another. A crash or a failure after the
    // players' commit loses the raises and marks still to come: standings and the wall then show the old names until the
    // next change, or until a guest who chose a name sends it again.
    public async Task AnnounceAsync(Guid sessionId)
    {
        var runs = await db.QuizRuns.AsNoTracking()
            .Where(r => r.SessionId == sessionId
                && !db.QuizRuns.Any(o => o.SlideId == r.SlideId && o.SessionId == sessionId && o.Number > r.Number))
            .Join(db.Slides, r => r.SlideId, s => s.Id, (r, s) => new { r.Id, s.DeckId, s.Position, s.DeletedAt })
            .ToListAsync();
        foreach (var run in runs)
        {
            using (await gate.EnterAsync())
            {
                await db.QuizRuns.Where(r => r.Id == run.Id).ExecuteUpdateAsync(set => set.SetProperty(r => r.Revision, r => r.Revision + 1));
            }
            if (run.DeletedAt == null)
            {
                changes.Changed(run.DeckId, run.Position + 1);
            }
        }
    }
}
