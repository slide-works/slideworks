using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// The talk's quizzes (SW-12 K2, K4): for each quiz slide the run QuizLastRuns gives, as one round with the run's id. Only
// the first three places and each question's totals are copied out of QuizResultsReader's answer, so never who picked what
// or which option was right. Its queries grow with the number of quizzes only. It checks no access. Per request.
[RegisterPerRequest(For = typeof(IQuizTalkResults))]
public class QuizTalkResults(QuizLastRuns lastRuns, QuizResultsReader results) : IQuizTalkResults
{
    private const string QUIZ = "quiz";
    private const int PLACES = 3;

    public async Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
    {
        var slides = talk.Slides.ToDictionary(s => s.Id);
        var items = new List<ResultItem>();
        foreach (var run in (await lastRuns.ListAsync(talk.DeckId)).Where(run => run.SessionId == talk.SessionId))
        {
            // A slide added while a running talk was read isn't among them: it shows in the next read.
            if (!slides.TryGetValue(run.SlideId, out var slide))
            {
                continue;
            }

            var read = await results.ReadAsync(run);
            var id = slide.Id.ToString();
            var deleted = slide.Number == null;
            var round = new TalkRound(run.Run.ToString(), 0, QUIZ, run.Title, talk.Live, read.People.Count, AnswersOf(read));
            items.Add(new ResultItem(id, false, slide.Number, deleted ? null : id, deleted, false, [new ResultRound(run.StartedAt, round)]));
        }
        return items;
    }

    // The places follow the podium's rule (QuizStandings.PodiumOf): the first three rows, and none when nobody scored.
    private static RoundAnswers.Quiz AnswersOf(QuizResults read)
        => new(
            read.People.Count == 0 || read.People[0].Points == 0
                ? []
                : [.. read.People.Take(PLACES).Select(p => new RoundAnswers.QuizPlace(p.Place, p.Name, p.Points))],
            [.. read.Questions.Select(QuizAgentQuestion.From).Select(TotalsOf)]);

    private static RoundAnswers.QuizTotals TotalsOf(QuizAgentQuestion asked)
        => new(
            asked.Number,
            asked.Question,
            [.. asked.Options.Zip(asked.Counts, (text, count) => new RoundAnswers.Option(text, count))],
            asked.Answered);
}
