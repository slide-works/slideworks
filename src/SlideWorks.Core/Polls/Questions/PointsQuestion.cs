using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// 100 points: a guest shares points between the options, or buys quadratic votes with them.
public sealed class PointsQuestion : IQuestionType
{
    public const string LAYOUT = "points";

    public string Layout => LAYOUT;

    public PollResults DefaultResults => PollResults.Live;

    public IReadOnlyList<string> Texts(JsonElement slots) => QuestionSlots.Texts(slots, "options");

    public QuestionAsk Ask(JsonElement slots) => new QuestionAsk.Points(VotingOf(slots));

    public string Shape(JsonElement slots)
        => $"{LAYOUT}:{Texts(slots).Count}:{(VotingOf(slots) == PointsVoting.Quadratic ? "quadratic" : "points")}";

    // TODO: replaced by the points' answer rules (C2).
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
        => throw new NotSupportedException("Points answers aren't checked yet.");

    // TODO: replaced by the averages and totals (C3).
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
        => throw new NotSupportedException("Points aren't counted yet.");

    // The average per option, or the total for quadratic votes.
    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results)
    {
        var quadratic = ((QuestionAsk.Points)ask).Voting == PointsVoting.Quadratic;
        return ((QuestionResults.Points)results).Rows.Select(row => quadratic ? row.Total : row.Average).ToList();
    }

    private static PointsVoting VotingOf(JsonElement slots)
        => QuestionSlots.Text(slots, "voting") == "quadratic" ? PointsVoting.Quadratic : PointsVoting.Points;
}
