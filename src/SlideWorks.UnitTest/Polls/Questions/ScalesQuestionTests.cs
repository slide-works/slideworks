using System.Text.Json;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class ScalesQuestionTests
{
    private static readonly ScalesQuestion Scales = new();
    private static readonly QuestionAsk.Scales OneToFive = new(1, 5, null, null);

    [Test]
    public void Ask_WhenSlotsLeaveTheEndsOut_ShouldRunFromOneToFive()
    {
        Scales.Ask(Slots("""{"question":"Q","statements":["A"]}""")).ShouldBe(OneToFive);
    }

    [Test]
    public void Ask_WhenSlotsNameTheEnds_ShouldCarryThem()
    {
        Scales.Ask(Slots("""{"question":"Q","statements":["A"],"min":0,"max":9,"minLabel":"Never","maxLabel":"Always"}"""))
            .ShouldBe(new QuestionAsk.Scales(0, 9, "Never", "Always"));
    }

    [TestCase("10.0")]
    [TestCase("1e1")]
    public void Ask_WhenAWholeNumberIsWrittenAsADecimal_ShouldReadItAsTheSameShape(string max)
    {
        var slots = Slots($$"""{"question":"Q","statements":["A"],"min":1.0,"max":{{max}}}""");

        Scales.Ask(slots).ShouldBe(new QuestionAsk.Scales(1, 10, null, null));
        Scales.Shape(slots).ShouldBe("scales:1:1:10");
    }

    [TestCase(new[] { 3 }, "values: expected 2 numbers")]
    [TestCase(new int[0], "values: expected 2 numbers")]
    [TestCase(new[] { 3, 4, 5 }, "values: expected 2 numbers")]
    public void Check_WhenAScoreIsMissing_ShouldNameTheRule(int[] values, string expected)
    {
        Scales.Check(OneToFive, 2, values).ShouldBe(expected);
    }

    [TestCase(new[] { 0, 3 }, "values[0]: must be 1 to 5")]
    [TestCase(new[] { 3, 6 }, "values[1]: must be 1 to 5")]
    public void Check_WhenAScoreIsOutsideTheScale_ShouldNameIt(int[] values, string expected)
    {
        Scales.Check(OneToFive, 2, values).ShouldBe(expected);
    }

    [Test]
    public void Check_WhenEveryScoreIsAnEndOfAScaleFromZero_ShouldPass()
    {
        Scales.Check(new QuestionAsk.Scales(0, 9, null, null), 2, [0, 9]).ShouldBeNull();
    }

    [Test]
    public void Count_WhenNobodyAnswered_ShouldHaveNullAverages()
    {
        var results = Count(OneToFive, 2);

        results.Rows.Count.ShouldBe(2);
        results.Rows.ShouldAllBe(row => row.Average == null);
        results.Rows[0].Counts.ShouldBe([0, 0, 0, 0, 0]);
        Scales.Room(OneToFive, results).ShouldBe([null, null]);
    }

    [Test]
    public void Count_WhenOneAnswerOnTenStepsFromZero_ShouldCountItFromTheLowEnd()
    {
        var results = Count(new QuestionAsk.Scales(0, 9, null, null), 2, [0, 9]);

        results.Rows[0].Average.ShouldBe(0m);
        results.Rows[0].Counts.ShouldBe([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        results.Rows[1].Average.ShouldBe(9m);
        results.Rows[1].Counts.ShouldBe([0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    }

    // 53 / 20 is 2.65, which a double holds as a little less.
    [Test]
    public void Count_WhenAverageEndsInFive_ShouldRoundAwayFromZero()
    {
        var answers = Enumerable.Range(0, 20).Select(guest => new[] { guest < 13 ? 3 : 2 }).ToArray();

        var results = Count(OneToFive, 1, answers);

        results.Rows[0].Average.ShouldBe(2.7m);
        results.Rows[0].Counts.ShouldBe([0, 7, 13, 0, 0]);
        Scales.Room(OneToFive, results).ShouldBe([2.7m]);
    }

    private static QuestionResults.Scales Count(QuestionAsk.Scales ask, int statements, params int[][] answers)
        => Scales.Count(ask, statements, answers).ShouldBeOfType<QuestionResults.Scales>();

    private static JsonElement Slots(string json) => JsonSerializer.Deserialize<JsonElement>(json);
}
