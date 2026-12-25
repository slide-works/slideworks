using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class RankingQuestionTests
{
    private static readonly RankingQuestion Ranking = new();
    private static readonly QuestionAsk.Ranking ByPlace = new(RankingFind.Order);

    [TestCase(new[] { 0, 1 })]
    [TestCase(new int[0])]
    public void Check_WhenAnItemIsMissing_ShouldAskForEveryItem(int[] values)
    {
        Ranking.Check(ByPlace, 3, values).ShouldBe("values: rank every item once");
    }

    [TestCase(new[] { 0, 1, 1 })]
    [TestCase(new[] { 0, 1, 2, 0 })]
    [TestCase(new[] { 1, 2, 3 })]
    [TestCase(new[] { -1, 0, 1 })]
    public void Check_WhenAnItemIsRepeatedOrUnknown_ShouldAskForEveryItem(int[] values)
    {
        Ranking.Check(ByPlace, 3, values).ShouldBe("values: rank every item once");
    }

    [Test]
    public void Check_WhenEveryItemIsThereOnceInAnyOrder_ShouldPass()
    {
        Ranking.Check(ByPlace, 3, [2, 0, 1]).ShouldBeNull();
    }

    [Test]
    public void Count_WhenNobodyAnswered_ShouldHaveNullAveragesAndNoOrder()
    {
        var results = Count(3);

        results.Rows.Select(row => row.Average).ShouldBe([null, null, null]);
        results.Order.ShouldBeEmpty();
        results.Runoff.ShouldBeNull();
        Ranking.Room(ByPlace, results).ShouldBe([null, null, null]);
    }

    [Test]
    public void Count_WhenOneBallot_ShouldKeepItsOrder()
    {
        var results = Count(3, [2, 0, 1]);

        results.Rows.Select(row => row.Average).ShouldBe([2m, 3m, 1m]);
        results.Order.ShouldBe([2, 0, 1]);
        results.Runoff.ShouldBeNull();
        Ranking.Room(ByPlace, results).ShouldBe([2m, 3m, 1m]);
    }

    [Test]
    public void Count_WhenTwoBallotsDisagreeOnEverything_ShouldPutTheTiedInWrittenOrder()
    {
        var results = Count(4, [3, 2, 1, 0], [0, 1, 2, 3]);

        results.Rows.Select(row => row.Average).ShouldBe([2.5m, 2.5m, 2.5m, 2.5m]);
        results.Order.ShouldBe([0, 1, 2, 3]);
    }

    // 51 guests put B first and 49 put A first: places 1.49 and 1.51, which both read 1.5.
    [Test]
    public void Count_WhenTwoAveragesReadTheSame_ShouldOrderByTheExactSums()
    {
        var results = Count(2, [.. Enumerable.Repeat<int[]>([0, 1], 49), .. Enumerable.Repeat<int[]>([1, 0], 51)]);

        results.Rows.Select(row => row.Average).ShouldBe([1.5m, 1.5m]);
        results.Order.ShouldBe([1, 0]);
    }

    [Test]
    public void Count_WhenTheDesignsBallots_ShouldPutFlakyDeploysFirst()
    {
        var results = Count(5, [.. DesignBallots.All()]);

        results.Rows.Select(row => row.Average).ShouldBe([2.8m, 1.8m, 2.4m, 2.9m, 5m]);
        results.Order.ShouldBe([1, 2, 0, 3, 4]);
        results.Runoff.ShouldBeNull();
        Ranking.Room(ByPlace, results).ShouldBe([3m, 1m, 2m, 4m, 5m]);
    }

    private static QuestionResults.Ranking Count(int items, params int[][] ballots)
        => Ranking.Count(ByPlace, items, ballots).ShouldBeOfType<QuestionResults.Ranking>();
}
