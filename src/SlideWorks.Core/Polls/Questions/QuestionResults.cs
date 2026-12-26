using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a round of a question adds up to (SW-10 C3): totals only, never who answered what. "type" is written first. Every
// list has one entry per text, by position, unless it says otherwise. Sent to the presenter and stored in a closed
// round's Final; phones never get it.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(Scales), "scales")]
[JsonDerivedType(typeof(Ranking), "ranking")]
[JsonDerivedType(typeof(Points), "points")]
[JsonDerivedType(typeof(Grid), "grid")]
[JsonDerivedType(typeof(Guess), "guess")]
[JsonDerivedType(typeof(Pin), "pin")]
public abstract record QuestionResults
{
    private QuestionResults()
    {
    }

    // These results without the single answers drawn as dots, for a reader who may not see them yet (C3).
    public virtual QuestionResults WithoutDots() => this;

    // These results as the poll tools give them to an agent (C10). A grid leaves its dots out, because they can be a few
    // thousand entries and its averages say where the ideas are. A pin keeps them: they are all it has to say where.
    public virtual QuestionResults ForAgent() => this;

    // The one way an average with a decimal is worked out: one decimal, half away from zero, and null when nobody answered. In decimal,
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

    // Rows hold each idea's average place, null when nobody placed it. A dot is [item, x, y, count]. Dots is null, and off
    // the wire, only for an agent: an empty list would read as nobody having answered.
    public sealed record Grid(
        IReadOnlyList<GridRow?> Rows,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<IReadOnlyList<int>>? Dots) : QuestionResults
    {
        public override QuestionResults WithoutDots() => this with { Dots = [] };

        public override QuestionResults ForAgent() => this with { Dots = null };
    }

    // x from the left, y from the bottom, 0 to 1000.
    public sealed record GridRow(int X, int Y);

    // Middle is the median guess, null when nobody guessed.
    public sealed record Guess(IReadOnlyList<GuessBin> Bins, int? Middle) : QuestionResults;

    public sealed record GuessBin(int From, int To, int Count);

    // A dot is [x, y, count]. Busiest is null when nobody dropped a pin.
    public sealed record Pin(IReadOnlyList<IReadOnlyList<int>> Dots, BusiestSpot? Busiest) : QuestionResults
    {
        public override QuestionResults WithoutDots() => this with { Dots = [] };
    }

    public sealed record BusiestSpot(PinRegion Region, int Count);
}
