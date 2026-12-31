using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The kept quick polls get_poll_results lists (C10), of every talk the deck had, in the order they were asked. It checks no
// access: the caller does. The polls, their rounds and the slide numbers are each read in one query, however many there are.
// Per request.
[RegisterPerRequest]
public class QuickPollResults(AppDbContext db, PollResultsRounds results, QuickPollOpenRounds openRounds, IAudienceRoster roster)
{
    private const int MAX_ANSWERS = 200;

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
        var opened = await openRounds.ReadAsync([.. asked.Where(IsOpenResponse).Select(q => q.Id)]);
        var sessionIds = asked.Where(IsOpenResponse).Select(q => q.SessionId).Distinct().ToList();
        var joins = (await db.AudienceJoins.AsNoTracking()
            .Where(j => sessionIds.Contains(j.SessionId))
            .Select(j => new { j.SessionId, j.JoinedAt })
            .ToListAsync())
            .ToLookup(j => j.SessionId, j => j.JoinedAt);

        var listed = new List<QuickPollResult>();
        // Ordered here: SQLite can't order by a DateTimeOffset.
        foreach (var quick in asked.OrderBy(q => q.StartedAt))
        {
            var open = IsOpenResponse(quick);
            var ran = quick.PollId is { } pollId ? rounds[pollId].OrderBy(r => r.Number).ToList() : [];
            var sent = opened[quick.Id].ToList();
            // Kept (C1, C11): a closed round has an answer, or for words and short texts a stored entry, hidden or not.
            var kept = open
                ? sent.Any(r => r.Round.ClosedAt != null && r.Entries.Count > 0)
                : ran.Any(r => r.ClosedAt != null && r.Final is { Answered: > 0 });
            if (!kept)
            {
                continue;
            }
            var question = QuickPollOpenRounds.QuestionOf(quick.SlotsJson);
            IReadOnlyList<string> options = open ? [] : PollReader.ContentOf(quick.Layout, quick.SlotsJson).Texts;
            var read = new List<PollResultsRound>();
            foreach (var round in ran)
            {
                read.Add(await results.OfAsync(round, quick.Layout, quick.SlotsJson, options));
            }
            foreach (var round in sent)
            {
                // A closed round counts who had joined by its end; an open one who has joined now.
                var joined = round.Round.ClosedAt is { } closed
                    ? joins[quick.SessionId].Count(at => at <= closed)
                    : await roster.CountAsync(quick.SessionId.ToString());
                read.Add(OpenRoundOf(quick.Preset, round, joined));
            }
            var number = numbers.TryGetValue(quick.AskedOnSlideId, out var now) ? now : quick.AskedOnNumber;
            listed.Add(new QuickPollResult(quick.Id.ToString(), quick.Preset, question, options, number, quick.StartedAt, read));
        }
        return listed;
    }

    private static bool IsOpenResponse(QuickPoll quick) => quick.Preset is QuickPreset.Cloud or QuickPreset.Text;

    // Totals only: hidden entries are left out, and no guest id goes with a word or an answer.
    private static QuickOpenResultsRound OpenRoundOf(QuickPreset preset, QuickOpenedRound opened, int joined)
    {
        var open = opened.Round.ClosedAt == null;
        var answered = WordCloudCounts.GuestsOf(opened.Entries);
        if (preset == QuickPreset.Cloud)
        {
            var words = WordCloudCounts.WordsOf(opened.Entries).Where(w => !w.Hidden).Select(w => new QuickResultsWord(w.Text, w.Count));
            var cloud = new QuickCloudResultsRound(opened.Round.Number, open, answered, joined, [.. words]);
            return new QuickOpenResultsRound(cloud.Number, open, answered, joined, cloud);
        }
        var answers = opened.Entries.Where(e => e.Position == 0 && e.HiddenAt == null).OrderBy(e => e.Arrival).Select(e => e.Text).ToList();
        var text = new QuickTextResultsRound(opened.Round.Number, open, answered, joined, [.. answers.Take(MAX_ANSWERS)], answers.Count);
        return new QuickOpenResultsRound(text.Number, open, answered, joined, text);
    }
}
