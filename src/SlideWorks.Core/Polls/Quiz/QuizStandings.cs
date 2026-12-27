namespace SlideWorks.Core.Polls.Quiz;

// The places of a run (SW-11 C9), worked out from its counting rounds.
public static class QuizStandings
{
    private const int PODIUM_PLACES = 3;

    // Every player, best first. rounds are in the order played; the last one is what Moved and Gained are measured by.
    // A question without an answer counts its whole limit as time, whether or not the player had joined by then.
    public static IReadOnlyList<QuizStanding> Of(
        IReadOnlyList<QuizCountingRound> rounds, IReadOnlyList<QuizEntrant> players, QuizScoringMode scoring)
    {
        // OrderBy and OrderByDescending are stable, so this order holds among players who share a place.
        var arrived = players.OrderBy(entrant => entrant.CameAt).ThenBy(entrant => entrant.Player)
            .Select(entrant => entrant.Player).ToList();
        var before = rounds.Count > 1
            ? Ranked(Totals(rounds.Take(rounds.Count - 1), arrived, scoring), scoring)
            : null;
        // While nobody had a point there was no place to climb or fall from: none is listed, and each counts as unmoved.
        var placesBefore = before?.Where(_ => before.Exists(row => row.Total.Points > 0))
            .ToDictionary(row => row.Total.Player, row => row.Place);
        var gained = Totals(rounds.TakeLast(1), arrived, scoring).ToDictionary(total => total.Player, total => total.Points);

        return
        [
            .. Ranked(Totals(rounds, arrived, scoring), scoring).Select(row => new QuizStanding(
                row.Total.Player,
                row.Total.Points,
                row.Total.Right,
                row.Total.TimeMs,
                row.Place,
                placesBefore is null ? null : placesBefore.GetValueOrDefault(row.Total.Player, row.Place) - row.Place,
                gained[row.Total.Player])),
        ];
    }

    // The player below the top three places who gained the most places; a tie goes to the higher place. Null when nobody
    // below the top three climbed. rows are what Of returned.
    public static QuizStanding? Climber(IReadOnlyList<QuizStanding> rows) =>
        rows.Where(row => row.Place > PODIUM_PLACES && row.Moved > 0)
            .OrderByDescending(row => row.Moved)
            .ThenBy(row => row.Place)
            .FirstOrDefault();

    // Null when nobody scored, which includes a run with no players.
    public static QuizPodium? PodiumOf(IReadOnlyList<QuizStanding> rows)
    {
        if (rows.Count == 0 || rows[0].Points == 0)
        {
            return null;
        }

        var tiedMore = rows.Skip(PODIUM_PLACES).Count(row => row.Place == rows[PODIUM_PLACES - 1].Place);
        return new QuizPodium([.. rows.Take(PODIUM_PLACES)], tiedMore, rows.Count(row => row.Place == 1));
    }

    // The points between the first row and the second: 0 when they are level, null with fewer than two players.
    public static int? Lead(IReadOnlyList<QuizStanding> rows) =>
        rows.Count < 2 ? null : rows[0].Points - rows[1].Points;

    private static List<Total> Totals(
        IEnumerable<QuizCountingRound> rounds, IReadOnlyList<Guid> players, QuizScoringMode scoring)
    {
        var played = rounds.ToList();
        return [.. players.Select(player => TotalOf(player, played, scoring))];
    }

    private static Total TotalOf(Guid player, IReadOnlyList<QuizCountingRound> rounds, QuizScoringMode scoring)
    {
        var points = 0;
        var right = 0;
        var timeMs = 0;
        foreach (var round in rounds)
        {
            if (!round.Answers.TryGetValue(player, out var answer))
            {
                timeMs += round.LimitMs;
                continue;
            }

            var correct = answer.Pick == round.CorrectOption;
            points += QuizScoring.Points(scoring, correct ? 1 : 0, answer.ElapsedMs, round.LimitMs);
            right += correct ? 1 : 0;
            timeMs += answer.ElapsedMs;
        }

        return new Total(player, points, right, timeMs);
    }

    // Best first with each one's place. Those level on everything that ranks share a place, and the next place is skipped.
    // While the best has no points everyone shares first, in both ways of scoring: time only splits points that were won.
    private static List<(Total Total, int Place)> Ranked(IReadOnlyList<Total> totals, QuizScoringMode scoring)
    {
        var byTime = scoring == QuizScoringMode.Accuracy;
        var ordered = totals.OrderByDescending(total => total.Points).ThenBy(total => byTime ? total.TimeMs : 0).ToList();
        var ranked = new List<(Total Total, int Place)>(ordered.Count);
        for (var index = 0; index < ordered.Count; index++)
        {
            var level = index > 0
                && ordered[index - 1].Points == ordered[index].Points
                && (!byTime || ordered[0].Points == 0 || ordered[index - 1].TimeMs == ordered[index].TimeMs);
            ranked.Add((ordered[index], level ? ranked[index - 1].Place : index + 1));
        }

        return ranked;
    }

    private sealed record Total(Guid Player, int Points, int Right, int TimeMs);
}
