using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Render.Print;

// The final leaderboard of each live quiz slide that was played in the session (C14). A quiz with no closed question or no
// player has no entry, so it prints its start screen. Only places, names, points and times are copied out: the PDF can be
// passed on.
[RegisterPerRequest(For = typeof(IPrintQuizResults))]
public class PrintQuizResults(AppDbContext db, IQuizSlides quizzes, QuizLastRuns lastRuns, QuizResultsReader results) : IPrintQuizResults
{
    private const int ROWS = 10;

    public async Task<IReadOnlyList<PrintQuiz>> ReadAsync(string deckId, Guid sessionId, CancellationToken ct)
    {
        var runs = (await lastRuns.ListAsync(deckId)).Where(run => run.SessionId == sessionId).ToDictionary(run => run.SlideId);
        var slideIds = runs.Keys.ToList();
        var slides = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && slideIds.Contains(s.Id))
            .OrderBy(s => s.Position)
            .Select(s => new { s.Id, s.Position })
            .ToListAsync(ct);

        var printed = new List<PrintQuiz>();
        foreach (var slide in slides)
        {
            // A slide that is no quiz any more draws as what it is now.
            if (await quizzes.FindAsync(deckId, slide.Position + 1) == null)
            {
                continue;
            }
            var read = await results.ReadAsync(runs[slide.Id]);
            if (read.People.Count == 0)
            {
                continue;
            }
            var rows = read.People.Take(ROWS).Select(QuizPlace.From).ToList();
            printed.Add(new PrintQuiz(slide.Position + 1, read.Scoring, rows, read.People.Count - rows.Count));
        }
        return printed;
    }
}
