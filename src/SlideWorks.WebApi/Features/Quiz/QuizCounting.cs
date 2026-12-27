using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;

namespace SlideWorks.WebApi.Features.Quiz;

// A run's rows as QuizStandings takes them (C9). Pure. rounds are one run's, answers theirs and players the run's session's.
public static class QuizCounting
{
    // Each question's counting round, in the order played: its last opened round, when that one is closed. So a replay's old
    // round counts while the new one is only scheduled.
    public static IReadOnlyList<PollRound> CountingRounds(IEnumerable<PollRound> rounds)
        =>
        [
            .. rounds.Where(round => round.OpenedAt != null)
                .GroupBy(round => round.Question)
                .Select(question => question.OrderByDescending(round => round.Number).First())
                .Where(round => round.ClosedAt != null)
                .OrderBy(round => round.OpenedAt),
        ];

    // The counting rounds as QuizStandings takes them, in CountingRounds' order. A stored pick is 0-based and Correct 1-based,
    // so the correct option is given 0-based. An answer of a guest without a player row is left out.
    public static IReadOnlyList<QuizCountingRound> Rounds(
        IEnumerable<PollRound> rounds, IEnumerable<PollAnswer> answers, IEnumerable<QuizPlayer> players)
    {
        var playerOf = players.ToDictionary(player => player.GuestId, player => player.Id, StringComparer.Ordinal);
        var answersOf = answers.ToLookup(answer => answer.RoundId);
        return
        [
            .. CountingRounds(rounds)
                .Select(round => new QuizCountingRound(
                    round.Correct!.Value - 1,
                    round.LimitMs!.Value,
                    answersOf[round.Id]
                        .Where(answer => playerOf.ContainsKey(answer.GuestId))
                        .ToDictionary(answer => playerOf[answer.GuestId], answer => new QuizAnswer(answer.Picks[0], answer.ElapsedMs!.Value)))),
        ];
    }

    public static IReadOnlyList<QuizEntrant> Entrants(IEnumerable<QuizPlayer> players)
        => [.. players.Select(player => new QuizEntrant(player.Id, player.CreatedAt))];
}
