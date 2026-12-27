using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Quiz;

// A quiz slide's results for an agent (C14). Only names, places, points, times and each question's totals are copied out of
// QuizResultsReader's answer: what it returns goes into an agent's context, so never who picked what or a correct option.
// It checks no access: the caller does.
[RegisterPerRequest]
public class QuizAgentResultsReader(AppDbContext db, QuizResultsReader results, QuizLastRuns lastRuns, IPublicUrls urls)
{
    // A big room's whole leaderboard is more than an agent can read.
    private const int ROWS = 50;

    public async Task<QuizAgentResults> ReadAsync(string deckId, QuizSlide quiz)
    {
        var runs = (await lastRuns.ListAsync(deckId)).Where(run => run.SlideId == quiz.Slide.Id).ToList();
        var sessionIds = runs.Select(run => run.SessionId).ToList();
        var talks = await db.AudienceSessions.AsNoTracking().Where(s => sessionIds.Contains(s.Id))
            .Select(s => new { s.Id, s.StartedAt, s.EndedAt })
            .ToDictionaryAsync(s => s.Id);
        var sessions = new List<QuizAgentSession>();
        foreach (var run in runs.OrderBy(run => talks[run.SessionId].StartedAt))
        {
            var read = await results.ReadAsync(run);
            sessions.Add(new QuizAgentSession(
                talks[run.SessionId].StartedAt,
                talks[run.SessionId].EndedAt == null,
                read.Scoring,
                read.People.Count,
                [.. read.People.Take(ROWS).Select(QuizPlace.From)],
                [.. read.Questions.Select(QuizAgentQuestion.From)]));
        }
        return new QuizAgentResults(quiz.Content.Title, $"{urls.Base}/decks/{Uri.EscapeDataString(deckId)}/quiz-results", sessions);
    }
}
