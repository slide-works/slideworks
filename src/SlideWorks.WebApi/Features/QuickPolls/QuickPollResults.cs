using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The kept quick polls get_poll_results lists (C10), of every talk the deck had, in the order they were asked. It checks no
// access: the caller does. The polls, their rounds and the slide numbers are each read in one query, however many there are.
// Per request.
[RegisterPerRequest]
public class QuickPollResults(AppDbContext db, PollResultsRounds results)
{
    // askedOn: only those asked on that slide, or null for the whole deck's.
    public async Task<IReadOnlyList<QuickPollResult>> ReadAsync(string deckId, Guid? askedOn)
    {
        var asked = await db.QuickPolls.AsNoTracking()
            .Where(q => q.DeckId == deckId && (askedOn == null || q.AskedOnSlideId == askedOn))
            .ToListAsync();
        var pollIds = asked.Where(q => q.PollId != null).Select(q => q.PollId!.Value).ToList();
        var rounds = (await db.PollRounds.AsNoTracking()
            .Where(r => r.Kind == PollKind.Quick && pollIds.Contains(r.PollId) && r.OpenedAt != null)
            .ToListAsync())
            .ToLookup(r => r.PollId);
        var slideIds = asked.Select(q => q.AskedOnSlideId).Distinct().ToList();
        var numbers = await db.Slides.AsNoTracking()
            .Where(s => slideIds.Contains(s.Id) && s.DeletedAt == null)
            .ToDictionaryAsync(s => s.Id, s => s.Position + 1);

        var listed = new List<QuickPollResult>();
        // Ordered here: SQLite can't order by a DateTimeOffset.
        foreach (var quick in asked.OrderBy(q => q.StartedAt))
        {
            var ran = quick.PollId is { } pollId ? rounds[pollId].OrderBy(r => r.Number).ToList() : [];
            // Kept (C1): a closed round has an answer.
            if (!ran.Any(r => r.ClosedAt != null && r.Final is { Answered: > 0 }))
            {
                continue;
            }
            var (question, options) = PollReader.ContentOf(quick.Layout, quick.SlotsJson);
            var read = new List<PollResultsRound>();
            foreach (var round in ran)
            {
                read.Add(await results.OfAsync(round, quick.Layout, quick.SlotsJson, options));
            }
            var number = numbers.TryGetValue(quick.AskedOnSlideId, out var now) ? now : quick.AskedOnNumber;
            listed.Add(new QuickPollResult(quick.Id.ToString(), quick.Preset, question, options, number, quick.StartedAt, read));
        }
        return listed;
    }
}
