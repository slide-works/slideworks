using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Features.Polls;

// The presenter's view made from a poll's rounds, a poll slide's and a quick poll's alike (V4, SW-619 C3): PollReader and
// QuickPollViews read the rows and hand them in, with the content of the layout and slots they are of and the seq they took
// before their first read. The current round is the unclosed one (draft or open), else the last that was opened and then
// closed, else none. It depends on neither of its callers, because PollReader depends on the quick poll's view. Per request.
[RegisterPerRequest]
public class PollRoundViews(AppDbContext db, IPollTallies tallies, TimeProvider clock)
{
    public async Task<PollControlView> OfAsync(
        long stamp,
        int slide,
        PollSettings settings,
        string layout,
        string slotsJson,
        IReadOnlyList<PollRound> rounds,
        int joined)
    {
        var (question, options) = PollReader.ContentOf(layout, slotsJson);
        var type = QuestionTypes.Find(layout);
        var ask = PollReader.AskOf(layout, slotsJson);
        var closed = rounds.Where(PollReader.IsClosed).ToList();
        var summaries = closed.Select(r => new PollRoundSummary(r.Number, r.Final!.Answered, r.JoinedAtClose ?? 0)).ToList();
        var unclosed = rounds.SingleOrDefault(r => r.ClosedAt == null);

        if (unclosed is { OpenedAt: not null })
        {
            var revealed = unclosed.RevealedAt != null;
            var roomSees = PollVisibility.RoomSees(settings.Results, revealed, closed: false);
            int answered;
            IReadOnlyList<int> counts = [];
            QuestionResults? results = null;
            if (type is null)
            {
                var tally = await tallies.ReadAsync(unclosed.Id.ToString(), options.Count);
                (answered, counts) = (tally.Answered, tally.Counts);
            }
            else
            {
                var tally = await tallies.ReadQuestionAsync(unclosed.Id.ToString(), type, ask!, options.Count, withDots: roomSees);
                (answered, results) = (tally.Answered, tally.Results);
            }
            var (replies, words) = await OpenOfAsync(settings, unclosed.Id);
            return new PollControlView(
                stamp, slide, unclosed.Id.ToString(), unclosed.Number, PollPhase.Open, settings, question, options,
                answered, joined, counts, roomSees, revealed, false, summaries,
                replies, words, ask, results, type, RoundClocks.Of(unclosed.ClosesAt, unclosed.LimitMs, clock.GetUtcNow()));
        }
        if (unclosed == null && closed.Count > 0 && PollReader.IsCurrent(closed[^1], layout, slotsJson))
        {
            var last = closed[^1];
            var final = last.Final!;
            var revealed = last.RevealedAt != null;
            var (replies, words) = await OpenOfAsync(settings, last.Id);
            return new PollControlView(
                stamp, slide, last.Id.ToString(), last.Number, PollPhase.Closed, settings, question, final.Options,
                final.Answered, last.JoinedAtClose ?? 0, final.Counts, PollVisibility.RoomSees(settings.Results, revealed, closed: true), revealed,
                last.AnswerShownAt != null, summaries, replies, words, ask,
                type is null ? null : final.Results ?? throw new InvalidOperationException($"Closed round {last.Id} of a question has no results."), type);
        }
        var number = unclosed?.Number ?? PollReader.NextNumber(rounds);
        return new PollControlView(
            stamp, slide, null, number, PollPhase.Draft, settings, question, options,
            0, joined, type is null ? new int[options.Count] : [], PollVisibility.RoomSees(settings.Results, revealed: false, closed: false), false, false, summaries,
            Ask: ask, Results: type?.Count(ask!, options.Count, []), QuestionType: type);
    }

    // The free replies on an open question, in the order they arrived, and the word cloud when the question is one.
    // Null on a choice poll, so the control view leaves them off.
    private async Task<(IReadOnlyList<string>? Replies, IReadOnlyList<PollWord>? Words)> OpenOfAsync(PollSettings settings, Guid roundId)
    {
        if (settings.Answers == PollAnswersForm.Choice)
        {
            return (null, null);
        }

        var texts = await db.PollAnswers.AsNoTracking()
            .Where(a => a.RoundId == roundId && a.Text != null)
            .OrderBy(a => a.UpdatedAt)
            .Select(a => a.Text!)
            .ToListAsync();
        return (OpenAnswers.Replies(texts), settings.Answers == PollAnswersForm.Cloud ? OpenAnswers.Words(texts) : null);
    }
}
