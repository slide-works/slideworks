using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// A round's typed answers a page at a time (SW-12 K4): an open text's wall, a slide's or a quick short text's, and a poll
// round that took texts. The numbers and the order are the ones the results' first answers have. "after" is the last number
// the caller has, so an answer hidden between two pages moves no other. Per request, because it uses the database.
[RegisterPerRequest(For = typeof(ITalkAnswers))]
public class TalkAnswersReader(AppDbContext db, PollForms forms) : ITalkAnswers
{
    private const string NOT_FOUND = "Answers not found";

    public async Task<AnswerPage> PageAsync(string deckId, Guid round, int after, int take, CancellationToken ct)
    {
        var shown = await WallAsync(deckId, round, ct) ?? await PollTextsAsync(deckId, round, ct) ?? throw new NotFoundException(NOT_FOUND);
        var rest = shown.Where(a => a.Number > after).ToList();
        var page = rest.Take(take).ToList();
        return new AnswerPage(page, shown.Count, rest.Count > page.Count ? page[^1].Number : null);
    }

    // The answers an open text's wall shows, or null when the deck has no open-text round with this id.
    private async Task<IReadOnlyList<TalkAnswer>?> WallAsync(string deckId, Guid roundId, CancellationToken ct)
    {
        var found = await (
            from round in db.OpenRounds
            join response in db.OpenResponses on round.OpenResponseId equals response.Id
            join session in db.AudienceSessions on round.SessionId equals session.Id
            where round.Id == roundId && round.OpenedAt != null && session.DeckId == deckId && response.Kind == OpenResponseKind.OpenText
            select round.Id).AnyAsync(ct);
        if (!found)
        {
            return null;
        }
        var entries = await OpenTextWall.InArrivalOrder(db.OpenEntries.AsNoTracking(), roundId)
            .Select(e => new { e.Text, Hidden = e.HiddenAt != null })
            .ToListAsync(ct);
        return [.. OpenTextWall.Number(entries.Select(e => (e.Text, e.Hidden))).Where(a => !a.Hidden).Select(a => new TalkAnswer(a.Number, a.Text))];
    }

    // The answers of a poll round that took texts, or null when the deck has no such round with this id.
    private async Task<IReadOnlyList<TalkAnswer>?> PollTextsAsync(string deckId, Guid roundId, CancellationToken ct)
    {
        var sessionId = await (
            from round in db.PollRounds
            join session in db.AudienceSessions on round.SessionId equals session.Id
            where round.Id == roundId && session.DeckId == deckId
            select (Guid?)session.Id).SingleOrDefaultAsync(ct);
        if (sessionId is not { } talk || (await forms.ReadAsync(talk, ct)).GetValueOrDefault(roundId) != PollAnswersForm.Text)
        {
            return null;
        }
        var texts = await TypedAnswerOrder.InOrder(db.PollAnswers.AsNoTracking().Where(a => a.RoundId == roundId))
            .Select(a => a.Text!)
            .ToListAsync(ct);
        return [.. texts.Select((text, index) => new TalkAnswer(index + 1, text))];
    }
}
