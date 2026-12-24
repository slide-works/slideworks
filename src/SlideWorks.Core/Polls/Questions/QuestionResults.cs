using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a round of a question adds up to (SW-10 C3): totals only, never who answered what. "type" is written first. Every
// list has one entry per text, by position, unless it says otherwise. Sent to the presenter and stored in a closed
// round's Final; phones never get it.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(Scales), "scales")]
[JsonDerivedType(typeof(Ranking), "ranking")]
[JsonDerivedType(typeof(Points), "points")]
public abstract record QuestionResults
{
    private QuestionResults()
    {
    }

    // The one way an average is worked out: one decimal, half away from zero, and null when nobody answered. In decimal,
    // because a double can't hold a half such as 2.65.
    public static decimal? AverageOf(long sum, int count)
        => count == 0 ? null : Math.Round((decimal)sum / count, 1, MidpointRounding.AwayFromZero);

    public sealed record Scales(IReadOnlyList<ScalesRow> Rows) : QuestionResults;

    // Counts has one entry per step, from the scale's Min.
    public sealed record ScalesRow(decimal? Average, IReadOnlyList<int> Counts);

    // Rows are in written order; Order holds positions, best first. Runoff is null unless the ranking looks for a winner.
    public sealed record Ranking(IReadOnlyList<RankingRow> Rows, IReadOnlyList<int> Order, RunoffResult? Runoff) : QuestionResults;

    // Average is the average place: 1 is best.
    public sealed record RankingRow(decimal? Average);

    public sealed record RunoffResult(IReadOnlyList<RunoffStep> Counts, int? Winner, bool Tie);

    // One count of a run-off: the votes per item, null once it is out, and the positions this count put out.
    public sealed record RunoffStep(IReadOnlyList<int?> Votes, IReadOnlyList<int> Out);

    // Rows are in written order; Order holds positions, most first.
    public sealed record Points(IReadOnlyList<PointsRow> Rows, IReadOnlyList<int> Order) : QuestionResults;

    public sealed record PointsRow(decimal? Average, int Total);
}
