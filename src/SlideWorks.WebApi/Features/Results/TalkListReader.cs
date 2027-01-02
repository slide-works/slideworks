using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// The deck's talks somebody answered in (SW-12 K5): a poll, question or quiz answer, a word or a text, hidden or not, or a
// question the results would list or count as hidden. An upvote is no answer. An ended talk without any is only counted,
// and a running one is neither. Its queries don't grow with the number of talks, and no guest id is read. It checks no
// access. Per request.
[RegisterPerRequest(For = typeof(ITalkList))]
public class TalkListReader(AppDbContext db, IDisplayDates dates) : ITalkList
{
    public async Task<TalkList> ReadAsync(string deckId, CancellationToken ct)
    {
        var title = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.Title).SingleAsync(ct);
        var talks = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.DeckId == deckId)
            .Select(s => new { s.Id, s.StartedAt, s.EndedAt })
            .ToListAsync(ct);
        var ids = talks.Select(t => t.Id).ToList();
        var answered = await AnsweredAsync(ids, ct);
        var joined = await db.AudienceJoins
            .Where(j => ids.Contains(j.SessionId))
            .GroupBy(j => j.SessionId)
            .Select(g => new { Talk = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Talk, g => g.Count, ct);

        // Ordered here: SQLite can't order by a DateTimeOffset.
        var listed = talks
            .Where(t => answered.Contains(t.Id))
            .OrderByDescending(t => t.StartedAt)
            .ThenBy(t => t.Id)
            .Select(t => new TalkListEntry(t.Id.ToString(), dates.Format(t.StartedAt), joined.GetValueOrDefault(t.Id), t.EndedAt == null))
            .ToList();
        return new TalkList(title, listed, talks.Count(t => t.EndedAt != null && !answered.Contains(t.Id)));
    }

    // Which of the talks have an answer.
    private async Task<HashSet<Guid>> AnsweredAsync(IReadOnlyList<Guid> talks, CancellationToken ct)
    {
        // A Q&A round's answers are upvotes.
        var picked = await db.PollRounds
            .Where(r => talks.Contains(r.SessionId) && r.Kind != PollKind.Qa && db.PollAnswers.Any(a => a.RoundId == r.Id))
            .Select(r => r.SessionId)
            .Distinct()
            .ToListAsync(ct);
        var typed = await db.OpenRounds
            .Where(r => talks.Contains(r.SessionId) && db.OpenEntries.Any(e => e.RoundId == r.Id))
            .Select(r => r.SessionId)
            .Distinct()
            .ToListAsync(ct);
        var asked = await (
            from question in db.Questions
            join round in db.PollRounds on question.RoundId equals round.Id
            where talks.Contains(round.SessionId) && question.WithdrawnAt == null
            select new { round.SessionId, question.State, Hidden = question.HiddenAt != null })
            .Distinct()
            .ToListAsync(ct);
        var counted = asked.Where(q => QuestionStatuses.Of(q.State, q.Hidden) != QuestionStatus.Waiting).Select(q => q.SessionId);
        return [.. picked, .. typed, .. counted];
    }
}
