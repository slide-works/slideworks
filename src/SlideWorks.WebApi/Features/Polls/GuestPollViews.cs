using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// What one guest's phone gets for a join code (V5, guest-poll.json): the activity on screen, which only IAudienceActivity
// builds, once for the phones that ask at the same time (GuestActivities); this guest's own answer in its round; and the round's tally, with counts only when PollVisibility.GuestSees says
// this guest may see them. On a question (SW-10 C5) the tally has Room in place of counts, under the same rule. Answered
// always goes (D21). An open round's tally is IPollTallies'; a closed round's is its Final, read through ClosedRounds.
// Once a guess's real number is shown (C6), Guess says how this guest's compares, from the round's Final. On a quiz the view
// is IQuizGuestViews' (SW-11 C10).
// Nothing here reads another guest's answer.
[RegisterPerRequest]
public class GuestPollViews(AppDbContext db, IAudienceSessions sessions, GuestActivities activities, IPollTallies tallies, PollRows rows, ClosedRounds closedRounds, TimeProvider clock, IQuizGuestViews quizzes)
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
        var view = await ReadAsync(seat, code, guestId, language);
        // Last, after every read, so the clock's now is the moment of sending.
        return view.Activity is { } activity
            ? view with { Activity = ActivityClocks.Restamp(activity, clock.GetUtcNow()) }
            : view;
    }

    private async Task<GuestPollView> ReadAsync(GuestSeat seat, string code, string guestId, string? language)
    {
        if (seat.SessionId is not { } sessionId)
        {
            return _nothing;
        }
        var activity = await activities.ForSessionAsync(seat.DeckId, sessionId, language);
        // A quiz (SW-11 C10) has its own view, on every step and with no tally: a phone never gets the poll's.
        if (activity?.Quiz is not null)
        {
            return await quizzes.GuestAsync(seat.DeckId, sessionId, guestId, activity)
                ?? throw new InvalidOperationException("A quiz activity has a guest view.");
        }
        if (activity?.Round is null || !Guid.TryParse(activity.Round, out var roundId))
        {
            return activity is null ? _nothing : new GuestPollView(activity, null, null, false);
        }
        var round = await db.PollRounds.AsNoTracking().Where(r => r.Id == roundId && r.SessionId == sessionId)
            .Select(RoundState.Columns).SingleOrDefaultAsync();
        if (round?.OpenedAt is null)
        {
            return new GuestPollView(activity, null, null, false);
        }
        var closed = round.ClosedAt is not null;
        var facts = round.ClosedAt is { } closedAt ? await closedRounds.ReadAsync(roundId, closedAt) : null;
        if (closed && facts is null)
        {
            // Reopened since it was read just above.
            return await ReadAsync(seat, code, guestId, language);
        }
        var mine = await MineAsync(roundId, guestId);
        var results = (await rows.PollSettingsAsync(round.PollId)).Results;
        var sees = PollVisibility.GuestSees(PollVisibility.RoomSees(results, round.RevealedAt is not null, closed), results, mine is not null);
        PollTally tally;
        if (activity is { QuestionType: { } type, Ask: { } ask })
        {
            var (answered, numbers) = await RoomAsync(roundId, facts, type, ask, activity.Options.Count, sees);
            tally = new PollTally(seat.DeckId, PollTallyTarget.Audience, activity.Round, answered, null, new TallyRoom(numbers));
        }
        else
        {
            var counts = facts is not null ? new PollCounts(facts.Answered, facts.Counts) : await tallies.ReadAsync(activity.Round, activity.Options.Count);
            tally = new PollTally(seat.DeckId, PollTallyTarget.Audience, activity.Round, counts.Answered, sees ? counts.Counts : null);
        }
        var joinedLate = closed && mine is null && seat.JoinedAt > round.ClosedAt;
        var standing = closed && activity.Answer is { } real && mine?.Values is { } values ? StandingOf(facts!, values[0], real) : null;
        return new GuestPollView(activity, mine, tally, joinedLate, standing);
    }

    // How many others guessed, and how many of them were further from the real number. An equal distance, the guest's own
    // included, is not further. In long, because two ends of a guess's range are further apart than an int can hold.
    private static GuessStanding StandingOf(ClosedRoundFacts facts, int mine, int real)
    {
        var guesses = facts.Guesses ?? throw new InvalidOperationException("A closed round of a guess has no guesses.");
        var away = Math.Abs((long)mine - real);
        return new GuessStanding(guesses.Count - 1, guesses.Count(guess => Math.Abs((long)guess - real) > away));
    }

    // The guest's own answer in the round, or null.
    public async Task<MyAnswer?> MineAsync(Guid roundId, string guestId)
    {
        var answer = await db.PollAnswers.AsNoTracking().SingleOrDefaultAsync(a => a.RoundId == roundId && a.GuestId == guestId);
        return answer is null ? null : new MyAnswer(answer.Picks, answer.Revision, answer.Text, answer.Values, answer.ElapsedMs);
    }

    // A question round's Answered and, for a guest who may see them, the number per text: counted now while it is open,
    // from its Final once closed. A guest who gets no number, hidden or because the type has none, needs only how many
    // answered, so no answer's values are read.
    private async Task<(int Answered, IReadOnlyList<decimal?>? Numbers)> RoomAsync(
        Guid roundId, ClosedRoundFacts? facts, IQuestionType type, QuestionAsk ask, int textCount, bool sees)
    {
        var numbered = sees && type.HasRoom;
        if (facts is not null)
        {
            return (facts.Answered, numbered ? type.Room(ask, facts.Results ?? throw new InvalidOperationException($"Closed round {roundId} of a question has no results.")) : null);
        }
        if (!numbered)
        {
            return (await db.PollAnswers.CountAsync(a => a.RoundId == roundId && a.Values != null), null);
        }
        var counted = await tallies.ReadQuestionAsync(roundId.ToString(), type, ask, textCount, withDots: false);
        return (counted.Answered, counted.Room);
    }
}
