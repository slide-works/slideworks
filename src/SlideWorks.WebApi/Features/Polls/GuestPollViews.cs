using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// What one guest's phone gets for a join code (V5, guest-poll.json): the activity on screen, which only IAudienceActivity
// builds; this guest's own answer in its round; and the round's tally, with counts only when PollVisibility.GuestSees says
// this guest may see them. On a question (SW-10 C5) the tally has Room in place of counts, under the same rule. Answered
// always goes (D21). An open round's tally is IPollTallies'; a closed round's is its Final.
// Once a guess's real number is shown (C6), Guess says how this guest's compares, from the round's Final.
// Nothing here reads another guest's answer.
[RegisterPerRequest]
public class GuestPollViews(AppDbContext db, IAudienceSessions sessions, IAudienceActivity activities, IPollTallies tallies, PollRows rows)
{
    private static readonly GuestPollView _nothing = new(null, null, null, false);

    // The guest's seat for a code, or null when no session has the code or, while it is live, this guest is not on the live
    // session's roster (has never joined it): either way the guest is told no_session. A known code that isn't live gives a
    // seat with no session.
    public async Task<GuestSeat?> SeatAsync(string code, string guestId)
    {
        var found = await sessions.FindAsync(code);
        if (found is null)
        {
            return null;
        }
        if (found.SessionId is null)
        {
            return new GuestSeat(found.DeckId, null, null);
        }
        var sessionId = Guid.Parse(found.SessionId);
        var joinedAt = await db.AudienceJoins.AsNoTracking()
            .Where(j => j.SessionId == sessionId && j.GuestId == guestId)
            .Select(j => (DateTimeOffset?)j.JoinedAt)
            .SingleOrDefaultAsync();
        return joinedAt is null ? null : new GuestSeat(found.DeckId, sessionId, joinedAt);
    }

    // The view for a seated guest. Every read is untracked, so a view built after a refused answer sees the rows as they are
    // now, not as this request first read them.
    public async Task<GuestPollView> ViewAsync(GuestSeat seat, string code, string guestId, string? language)
    {
        if (seat.SessionId is not { } sessionId)
        {
            return _nothing;
        }
        var activity = await activities.ForCodeAsync(code, language);
        if (activity?.Round is null || !Guid.TryParse(activity.Round, out var roundId))
        {
            return activity is null ? _nothing : new GuestPollView(activity, null, null, false);
        }
        var round = await db.PollRounds.AsNoTracking().SingleOrDefaultAsync(r => r.Id == roundId && r.SessionId == sessionId);
        if (round?.OpenedAt is null)
        {
            return new GuestPollView(activity, null, null, false);
        }
        var mine = await MineAsync(roundId, guestId);
        var results = (await rows.RoundSettingsAsync(round)).Results;
        var closed = round.ClosedAt is not null;
        var sees = PollVisibility.GuestSees(PollVisibility.RoomSees(results, round.RevealedAt is not null, closed), results, mine is not null);
        PollTally tally;
        if (activity is { QuestionType: { } type, Ask: { } ask })
        {
            var (answered, numbers) = await RoomAsync(round, type, ask, activity.Options.Count);
            tally = new PollTally(seat.DeckId, PollTallyTarget.Audience, activity.Round, answered, null, new TallyRoom(sees ? numbers : null));
        }
        else
        {
            var counts = closed ? new PollCounts(FinalOf(round).Answered, FinalOf(round).Counts) : await tallies.ReadAsync(activity.Round, activity.Options.Count);
            tally = new PollTally(seat.DeckId, PollTallyTarget.Audience, activity.Round, counts.Answered, sees ? counts.Counts : null);
        }
        var joinedLate = closed && mine is null && seat.JoinedAt > round.ClosedAt;
        var standing = closed && activity.Answer is { } real && mine?.Values is { } values ? StandingOf(FinalOf(round), values[0], real) : null;
        return new GuestPollView(activity, mine, tally, joinedLate, standing);
    }

    // How many others guessed, and how many of them were further from the real number. An equal distance, the guest's own
    // included, is not further. In long, because two ends of a guess's range are further apart than an int can hold.
    private static GuessStanding StandingOf(PollFinal final, int mine, int real)
    {
        var guesses = final.Guesses ?? throw new InvalidOperationException("A closed round of a guess has no guesses.");
        var away = Math.Abs((long)mine - real);
        return new GuessStanding(guesses.Count - 1, guesses.Count(guess => Math.Abs((long)guess - real) > away));
    }

    // The guest's own answer in the round, or null.
    public async Task<MyAnswer?> MineAsync(Guid roundId, string guestId)
    {
        var answer = await db.PollAnswers.AsNoTracking().SingleOrDefaultAsync(a => a.RoundId == roundId && a.GuestId == guestId);
        return answer is null ? null : new MyAnswer(answer.Picks, answer.Revision, answer.Text, answer.Values);
    }

    // A question round's Answered and number per text: counted now while it is open, from its Final once closed.
    private async Task<(int Answered, IReadOnlyList<decimal?>? Numbers)> RoomAsync(PollRound round, IQuestionType type, QuestionAsk ask, int textCount)
    {
        if (round.ClosedAt is null)
        {
            var counted = await tallies.ReadQuestionAsync(round.Id.ToString(), type, ask, textCount, withDots: false);
            return (counted.Answered, counted.Room);
        }
        var final = FinalOf(round);
        var results = final.Results ?? throw new InvalidOperationException($"Closed round {round.Id} of a question has no results.");
        return (final.Answered, type.Room(ask, results));
    }

    private static PollFinal FinalOf(PollRound round)
        => round.Final ?? throw new InvalidOperationException($"Closed round {round.Id} has no final result.");
}
