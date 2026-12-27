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
        // An ended session's runs are left behind with it, so a deck that isn't live has none.
        return await db.QuizRuns.AsNoTracking()
            .Where(r => r.SlideId == quiz.Slide.Id && db.AudienceSessions.Any(s => s.Id == r.SessionId && s.DeckId == deckId && s.EndedAt == null))
            .OrderByDescending(r => r.Number)
            .Select(r => (int?)r.Step)
            .FirstOrDefaultAsync();
    }
}
