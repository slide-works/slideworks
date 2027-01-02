using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// The composer (K4): reads the talk, its slides and forms once, asks the four sources one after another and makes their
// items one talk in one order. It checks no access. Per request.
[RegisterPerRequest(For = typeof(ITalkResults))]
public class TalkResultsReader(
    AppDbContext db,
    ResultSlides slides,
    PollForms forms,
    IPollTalkResults polls,
    IOpenTalkResults open,
    IQaTalkResults qa,
    IQuizTalkResults quizzes) : ITalkResults
{
    private const string NOT_FOUND = "Talk not found";

    public async Task<TalkResults> ReadAsync(string deckId, Guid talk, int first, CancellationToken ct)
    {
        var session = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.Id == talk && s.DeckId == deckId)
            .Select(s => new { s.StartedAt, s.EndedAt, Joined = db.AudienceJoins.Count(j => j.SessionId == s.Id) })
            .SingleOrDefaultAsync(ct) ?? throw new NotFoundException(NOT_FOUND);
        var read = new ResultTalk(deckId, talk, session.EndedAt == null, await slides.ReadAsync(deckId, ct), await forms.ReadAsync(talk, ct));
        List<ResultItem> items =
        [
            .. await polls.ReadAsync(read, first, ct),
            .. await open.ReadAsync(read, first, ct),
            .. await qa.ReadAsync(read, first, ct),
            .. await quizzes.ReadAsync(read, first, ct),
        ];
        return new TalkResults(talk.ToString(), session.StartedAt, session.EndedAt, session.Joined, Compose(items));
    }

    // Items with the same Id are one question. Its rounds are numbered in the order they opened, and Edited is that of the
    // item with the newest one. Questions on a slide go by its number, the slide's own before its quick polls; the rest
    // follow. Quick polls, and questions without a slide, go by their first round. Ties go by Id.
    public static IReadOnlyList<TalkQuestion> Compose(IEnumerable<ResultItem> items)
        => [.. items
            .GroupBy(item => item.Id)
            .Select(Join)
            .OrderBy(q => q.Question.Slide ?? int.MaxValue)
            .ThenBy(q => q.Question.Slide != null && q.Question.Quick)
            .ThenBy(q => q.Question.Slide == null || q.Question.Quick ? q.FirstOpenedAt : default)
            .ThenBy(q => q.Question.Id, StringComparer.Ordinal)
            .Select(q => q.Question)];

    private static (TalkQuestion Question, DateTimeOffset FirstOpenedAt) Join(IGrouping<string, ResultItem> items)
    {
        var rounds = items
            .SelectMany(item => item.Rounds, (item, round) => (Item: item, Round: round))
            .OrderBy(r => r.Round.OpenedAt)
            .ThenBy(r => r.Round.Round.Id, StringComparer.Ordinal)
            .ToList();
        var newest = rounds[^1].Item;
        var question = new TalkQuestion(
            items.Key,
            newest.Quick,
            newest.Slide,
            newest.SlideId,
            newest.Deleted,
            newest.Edited,
            [.. rounds.Select((r, index) => r.Round.Round with { Number = index + 1 })]);
        return (question, rounds[0].Round.OpenedAt);
    }
}
