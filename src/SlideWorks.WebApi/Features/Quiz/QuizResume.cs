using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.Quiz;

// IQuizResume, whose comment is the contract.
[RegisterPerRequest(For = typeof(IQuizResume))]
public class QuizResume(AppDbContext db, IQuizSlides quizzes) : IQuizResume
{
    public async Task<int?> StepAsync(string deckId, int slide)
    {
        if (await quizzes.FindAsync(deckId, slide) is not { } quiz)
        {
            return null;
        }
        var session = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.EndedAt == null)
            .Select(s => (Guid?)s.Id)
            .SingleOrDefaultAsync();
        if (session == null)
        {
            return null;
        }
        var step = await db.QuizRuns.AsNoTracking()
            .Where(r => r.SlideId == quiz.Slide.Id && r.SessionId == session)
            .OrderByDescending(r => r.Number)
            .Select(r => (int?)r.Step)
            .FirstOrDefaultAsync();
        return step ?? 0;
    }
}
