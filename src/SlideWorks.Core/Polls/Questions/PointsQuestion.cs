using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// 100 points: a guest shares points between the options, or buys quadratic votes with them.
public sealed class PointsQuestion : IQuestionType
{
    public const string LAYOUT = "points";

    private const string TEXTS = "options";

    private const int BUDGET = 100;
    private const int STEP = 5;

    // The most votes one option can take: their square is the whole budget.
    private const int MOST_VOTES = 10;

    public string Layout => LAYOUT;

    public string? TextsSlot => TEXTS;

    public PollResults DefaultResults => PollResults.Live;

    public IReadOnlyList<string> Texts(JsonElement slots) => QuestionSlots.Texts(slots, TEXTS);

    public QuestionAsk Ask(JsonElement slots) => new QuestionAsk.Points(VotingOf(slots));

    public string Shape(JsonElement slots)
        => $"{LAYOUT}:{Texts(slots).Count}:{(VotingOf(slots) == PointsVoting.Quadratic ? "quadratic" : "points")}";

    public QuestionRoundSettings? Settings(string shape) => shape.Split(':') switch
    {
        [LAYOUT, _, "points"] => new QuestionRoundSettings.Points(PointsVoting.Points),
        [LAYOUT, _, "quadratic"] => new QuestionRoundSettings.Points(PointsVoting.Quadratic),
        _ => null,
    };

    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
    {
        if (values.Count != textCount)
        {
            return $"values: expected {textCount} numbers";
        }

        return ((QuestionAsk.Points)ask).Voting == PointsVoting.Quadratic ? CheckVotes(values) : CheckPoints(values);
    }

    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
    {
        var rows = Enumerable.Range(0, textCount).Select(option =>
        {
            var total = answers.Sum(answer => answer[option]);
            return new QuestionResults.PointsRow(QuestionResults.AverageOf(total, answers.Count), total);
        }).ToList();

        // A stable sort, so options with the same total stay as written.
        var order = Enumerable.Range(0, textCount).OrderByDescending(option => rows[option].Total).ToList();
        return new QuestionResults.Points(rows, order);
    }

    // The average per option, or the total for quadratic votes.
    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results)
    {
        var quadratic = ((QuestionAsk.Points)ask).Voting == PointsVoting.Quadratic;
        return ((QuestionResults.Points)results).Rows.Select(row => quadratic ? row.Total : row.Average).ToList();
    }

    private static string? CheckPoints(IReadOnlyList<int> points)
    {
        for (var i = 0; i < points.Count; i++)
        {
            if (points[i] is < 0 or > BUDGET)
            {
                return $"values[{i}]: must be 0 to {BUDGET}";
            }

            if (points[i] % STEP != 0)
            {
                return $"values[{i}]: must be a multiple of {STEP}";
            }
        }

        return points.Sum() == BUDGET ? null : $"values: use all {BUDGET} points";
    }

    // Each vote's size is checked before any is squared, so a huge one can't overflow.
    private static string? CheckVotes(IReadOnlyList<int> votes)
    {
        for (var i = 0; i < votes.Count; i++)
        {
            if (votes[i] is < 0 or > MOST_VOTES)
            {
                return $"values[{i}]: must be 0 to {MOST_VOTES}";
            }
        }

        var cost = votes.Sum(vote => vote * vote);
        if (cost > BUDGET)
        {
            return $"values: at most {BUDGET} points";
        }

        return cost == 0 ? "values: give at least one vote" : null;
    }

    private static PointsVoting VotingOf(JsonElement slots)
        => QuestionSlots.Text(slots, "voting") == "quadratic" ? PointsVoting.Quadratic : PointsVoting.Points;
}
