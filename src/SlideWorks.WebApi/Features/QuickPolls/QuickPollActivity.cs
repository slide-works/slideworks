using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The phone's activity for a quick poll (SW-619 C4): the session's quick poll that is not dismissed, while the presenter is
// on the slide it was asked on, by the slide's id, so it follows the slide when the deck is reordered. The phase is its
// last opened round's, open or closed, never draft. The question and the texts are those on the quick poll's row, English
// and as typed, whatever the reader's language: a phone words an untyped preset itself. RoomSeesCounts is PollVisibility's.
// A word cloud or short text takes its round from its open-response rounds. It carries no counts. It only reads, and reads untracked, so it sees the rows as they are now.
[RegisterPerRequest(For = typeof(IQuickPollActivity))]
public class QuickPollActivity(AppDbContext db, PollRows rows) : IQuickPollActivity
{
    public async Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide)
    {
        var quick = await db.QuickPolls.AsNoTracking()
            .Where(q => q.SessionId == sessionId && q.DeckId == deckId && q.DismissedAt == null
                && db.Slides.Any(s => s.Id == q.AskedOnSlideId && s.DeletedAt == null && s.Position == slide - 1))
            .SingleOrDefaultAsync();
        if (quick == null)
        {
            return null;
        }
        if (quick.PollId is not { } pollId)
        {
            return await OpenActivityAsync(quick);
        }
        var round = await db.PollRounds.AsNoTracking()
            .Where(r => r.PollId == pollId && r.OpenedAt != null)
            .OrderByDescending(r => r.Number)
            .Select(RoundState.Columns)
            .FirstOrDefaultAsync();
        if (round is null)
        {
            return null;
        }
        var settings = await rows.PollSettingsAsync(pollId);
        var closed = round.ClosedAt is not null;
        var (question, options) = PollReader.ContentOf(quick.Layout, quick.SlotsJson);
        return new PollActivity(
            round.Id.ToString(), round.Number, closed ? PollPhase.Closed : PollPhase.Open, question, options,
            settings.Pick, settings.Max, settings.Results,
            PollVisibility.RoomSees(settings.Results, round.RevealedAt is not null, closed), Correct: null,
            Ask: PollReader.AskOf(quick.Layout, quick.SlotsJson),
            QuestionType: QuestionTypes.Find(quick.Layout),
            Quick: new QuickActivity(quick.Preset, quick.Typed));
    }

    // A word cloud or short text's: no texts to pick from, and its results show as they arrive.
    private async Task<PollActivity?> OpenActivityAsync(QuickPoll quick)
    {
        var round = await (
            from r in db.OpenRounds.AsNoTracking()
            join response in db.OpenResponses on r.OpenResponseId equals response.Id
            where response.QuickPollId == quick.Id && r.OpenedAt != null
            orderby r.Number descending
            select new { r.Id, r.Number, r.ClosedAt }).FirstOrDefaultAsync();
        if (round is null)
        {
            return null;
        }
        return new PollActivity(
            round.Id.ToString(), round.Number, round.ClosedAt == null ? PollPhase.Open : PollPhase.Closed, QuickPollOpenRounds.QuestionOf(quick.SlotsJson), [],
            PollPick.One, Max: null, PollResults.Live, RoomSeesCounts: true, Correct: null,
            Quick: new QuickActivity(quick.Preset, quick.Typed));
    }
}
