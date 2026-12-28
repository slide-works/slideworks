using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// How a round is closed, a slide's and a quick poll's alike (SW-619 C1): ClosedAt, JoinedAtClose (the roster's count) and
// Final, counted from the answer rows with the texts of the layout and slots given. It runs inside the caller's
// transaction, which already holds the deck's poll lock. Per request.
[RegisterPerRequest]
public class RoundClosing(AppDbContext db, IAudienceRoster roster, TimeProvider clock)
{
    // Returns how many answered. A round that is already closed is left as it is.
    public async Task<int> CloseAsync(PollRound round, string layout, string slotsJson)
    {
        // Invariant: Final counts exactly the answers that were accepted. The answer writer takes this lock for its commit and
        // re-checks ClosedAt under it, so an answer is either committed before this read or refused after ClosedAt is set.
        await db.LockAsync(Polls.RoundLock(round.Id));
        // The stored row, not the caller's copy, which may be older than the lock.
        var stored = await db.PollRounds.AsNoTracking().Where(r => r.Id == round.Id).Select(r => new { r.ClosedAt, r.Final }).SingleAsync();
        if (stored.ClosedAt != null)
        {
            return stored.Final?.Answered ?? 0;
        }
        var final = await FinalAsync(round, layout, slotsJson);
        round.ClosedAt = clock.GetUtcNow();
        round.JoinedAtClose = await roster.CountAsync(round.SessionId.ToString());
        round.Final = final;
        await db.SaveChangesAsync();
        return final.Answered;
    }

    // A question is counted by its type (SW-10 C4), which leaves out an answer that no longer fits the slide, dots included.
    private async Task<PollFinal> FinalAsync(PollRound round, string layout, string slotsJson)
    {
        var (_, texts) = PollReader.ContentOf(layout, slotsJson);
        if (QuestionTypes.Find(layout) is { } type)
        {
            // Read on this context's connection: a second one, taken while this one holds the locks, could wait for a free
            // connection that those waiting on the locks have.
            var values = await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == round.Id).Select(a => a.Values).ToListAsync();
            var tally = QuestionCounting.Of(type, PollReader.AskOf(layout, slotsJson)!, texts.Count, values);
            return new PollFinal(texts, [], tally.Answered, tally.Results, tally.Guesses);
        }
        var answers = await db.PollAnswers.Where(a => a.RoundId == round.Id).Select(a => a.Picks).ToListAsync();
        var counts = texts.Select((_, position) => answers.Count(picks => picks.Contains(position))).ToList();
        return new PollFinal(texts, counts, answers.Count);
    }
}
