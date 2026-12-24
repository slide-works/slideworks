using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class PointsQuestionTests
{
    private static readonly PointsQuestion Points = new();
    private static readonly QuestionAsk.Points Plain = new(PointsVoting.Points);
    private static readonly QuestionAsk.Points Quadratic = new(PointsVoting.Quadratic);

    [TestCase(new[] { 50, 50 })]
    [TestCase(new[] { 50, 25, 25, 0 })]
    public void Check_WhenTheCountIsWrong_ShouldSayHowManyNumbers(int[] values)
    {
        Points.Check(Plain, 3, values).ShouldBe("values: expected 3 numbers");
        Points.Check(Quadratic, 3, values).ShouldBe("values: expected 3 numbers");
    }

    [Test]
    public void Check_WhenPointsAddUpToNinetyFive_ShouldAskForAll()
    {
        Points.Check(Plain, 3, [50, 25, 20]).ShouldBe("values: use all 100 points");
    }

    [TestCase(new[] { 0, 0, 0 })]
    [TestCase(new[] { 50, 50, 5 })]
    public void Check_WhenPointsDoNotAddUpToAHundred_ShouldAskForAll(int[] values)
    {
        Points.Check(Plain, 3, values).ShouldBe("values: use all 100 points");
    }

    [TestCase(new[] { 100, 0, 0 })]
    [TestCase(new[] { 0, 95, 5 })]
    public void Check_WhenPointsUseAllAHundred_ShouldPass(int[] values)
    {
        Points.Check(Plain, 3, values).ShouldBeNull();
    }

    [TestCase(new[] { -5, 100, 5 }, "values[0]: must be 0 to 100")]
    [TestCase(new[] { 0, 105, -5 }, "values[1]: must be 0 to 100")]
    [TestCase(new[] { 35, 33, 32 }, "values[1]: must be a multiple of 5")]
    public void Check_WhenOneNumberOfPointsIsWrong_ShouldNameItBeforeTheTotal(int[] values, string expected)
    {
        Points.Check(Plain, 3, values).ShouldBe(expected);
    }

    // The square of 65,536 is 0 in an int, and the largest int's is 1.
    [TestCase(11)]
    [TestCase(65_536)]
    [TestCase(int.MaxValue)]
    public void Check_WhenAVoteIsHuge_ShouldBeRefusedWithoutOverflow(int votes)
    {
        Points.Check(Quadratic, 2, [1, votes]).ShouldBe("values[1]: must be 0 to 10");
    }

    [Test]
    public void Check_WhenAVoteIsNegative_ShouldNameIt()
    {
        Points.Check(Quadratic, 2, [-5, 1]).ShouldBe("values[0]: must be 0 to 10");
    }

    [TestCase(new[] { 10, 0, 0 })]
    [TestCase(new[] { 8, 6, 0 })]
    public void Check_WhenQuadraticCostsExactlyAHundred_ShouldPass(int[] votes)
    {
        Points.Check(Quadratic, 3, votes).ShouldBeNull();
    }

    [Test]
    public void Check_WhenQuadraticLeavesPointsOver_ShouldPass()
    {
        Points.Check(Quadratic, 3, [1, 0, 0]).ShouldBeNull();
    }

    [TestCase(new[] { 10, 1, 0 })]
    [TestCase(new[] { 6, 6, 6 })]
    public void Check_WhenQuadraticCostsMoreThanAHundred_ShouldBeRefused(int[] votes)
    {
        Points.Check(Quadratic, 3, votes).ShouldBe("values: at most 100 points");
    }

    [Test]
    public void Check_WhenNoVoteIsCast_ShouldAskForOne()
    {
        Points.Check(Quadratic, 3, [0, 0, 0]).ShouldBe("values: give at least one vote");
    }

    [Test]
    public void Count_WhenNobodyAnswered_ShouldHaveNullAveragesAndZeroTotals()
    {
        var results = Count(Plain, 2);

        results.Rows.ShouldBe([new(null, 0), new(null, 0)]);
        results.Order.ShouldBe([0, 1]);
        Points.Room(Plain, results).ShouldBe([null, null]);
    }

    [Test]
    public void Count_WhenPointsAreShared_ShouldOrderByTotalAndTellTheRoomTheAverage()
    {
        var results = Count(Plain, 3, [20, 30, 50], [0, 40, 60]);

        results.Rows.ShouldBe([new(10m, 20), new(35m, 70), new(55m, 110)]);
        results.Order.ShouldBe([2, 1, 0]);
        Points.Room(Plain, results).ShouldBe([10m, 35m, 55m]);
    }

    [Test]
    public void Count_WhenTotalsAreLevel_ShouldKeepWrittenOrder()
    {
        var results = Count(Plain, 4, [10, 40, 10, 40], [30, 20, 30, 20], [0, 50, 0, 50]);

        results.Rows.Select(row => row.Total).ShouldBe([40, 110, 40, 110]);
        results.Order.ShouldBe([1, 3, 0, 2]);
    }

    // 5 / 11 is 0.45 and 6 / 11 is 0.55: both read 0.5, and the larger total still goes first.
    [Test]
    public void Count_WhenTwoAveragesReadTheSame_ShouldOrderByWhatTheyWereBeforeRounding()
    {
        var answers = Enumerable.Range(0, 11).Select(guest => guest < 5 ? new[] { 1, 0 } : [0, 1]).ToArray();

        var results = Count(Quadratic, 2, answers);

        results.Rows.ShouldBe([new(0.5m, 5), new(0.5m, 6)]);
        results.Order.ShouldBe([1, 0]);
    }

    // 3335 / 100 is 33.35.
    [Test]
    public void Count_WhenAverageEndsInFive_ShouldRoundAwayFromZero()
    {
        var answers = Enumerable.Range(0, 100).Select(guest => guest < 67 ? new[] { 35, 65 } : [30, 70]).ToArray();

        var results = Count(Plain, 2, answers);

        results.Rows.ShouldBe([new(33.4m, 3335), new(66.7m, 6665)]);
    }

    [Test]
    public void Count_WhenVotesAreQuadratic_ShouldTellTheRoomTheTotal()
    {
        var results = Count(Quadratic, 3, [10, 0, 0], [3, 9, 0], [0, 5, 0]);

        results.Rows.ShouldBe([new(4.3m, 13), new(4.7m, 14), new(0m, 0)]);
        results.Order.ShouldBe([1, 0, 2]);
        Points.Room(Quadratic, results).ShouldBe([13m, 14m, 0m]);
    }

    private static QuestionResults.Points Count(QuestionAsk.Points ask, int options, params int[][] answers)
        => Points.Count(ask, options, answers).ShouldBeOfType<QuestionResults.Points>();
}
