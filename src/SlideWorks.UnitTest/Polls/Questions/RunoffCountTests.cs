using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

// The run-off, as a ranking that looks for a winner counts it.
[TestFixture]
public class RunoffCountTests
{
    private static readonly RankingQuestion Ranking = new();
    private static readonly QuestionAsk.Ranking Winner = new(RankingFind.Winner);

    [Test]
    public void Count_WhenTheDesignsBallots_ShouldPickUnclearTickets()
    {
        var results = Count(5, [.. DesignBallots.All()]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(
            runoff,
            ([13, 6, 8, 11, 0], [4]),
            ([13, 6, 8, 11, null], [1]),
            ([13, null, 14, 11, null], [3]),
            ([13, null, 25, null, null], []));
        runoff.Winner.ShouldBe(2);
        runoff.Tie.ShouldBeFalse();
        results.Order.ShouldBe([2, 0, 3, 1, 4]);
        results.Rows.Select(row => row.Average).ShouldBe([2.8m, 1.8m, 2.4m, 2.9m, 5m]);
        Ranking.Room(Winner, results).ShouldBe([2m, 4m, 1m, 3m, 5m]);
    }

    [Test]
    public void Count_WhenFewestIsShared_ShouldDropTheWorseAveragePlaceAndSayTie()
    {
        // B and C have one first choice each. B's places add up to 10 and C's to 7, so B goes, though C is written later.
        // Then A and C are level on votes and on places, so C, the one written later, goes.
        var results = Count(3, [0, 2, 1], [0, 2, 1], [1, 2, 0], [2, 0, 1]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(runoff, ([2, 1, 1], [1]), ([2, null, 2], [2]), ([4, null, null], []));
        runoff.Winner.ShouldBe(0);
        runoff.Tie.ShouldBeTrue();
        results.Order.ShouldBe([0, 2, 1]);
    }

    [Test]
    public void Count_WhenTwoAreLevelAtTheEnd_ShouldPickOneAndSayTie()
    {
        var results = Count(2, [1, 0], [0, 1]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(runoff, ([1, 1], [1]), ([2, null], []));
        runoff.Winner.ShouldBe(0);
        runoff.Tie.ShouldBeTrue();
        results.Order.ShouldBe([0, 1]);
    }

    [Test]
    public void Count_WhenAllAreLevelInTheFirstCount_ShouldDropTheOneWrittenLastAndSayTie()
    {
        var results = Count(3, [0, 1, 2], [1, 2, 0], [2, 0, 1]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(runoff, ([1, 1, 1], [2]), ([2, 1, null], []));
        runoff.Winner.ShouldBe(0);
        runoff.Tie.ShouldBeTrue();
        results.Order.ShouldBe([0, 1, 2]);
    }

    [Test]
    public void Count_WhenFiveOfEightGetNoFirstChoice_ShouldPutThemOutTogether()
    {
        var results = Count(
            8,
            [5, 0, 1, 2, 3, 4, 6, 7],
            [5, 0, 1, 2, 3, 4, 6, 7],
            [2, 0, 1, 3, 4, 5, 6, 7],
            [2, 0, 1, 3, 4, 5, 6, 7],
            [7, 2, 0, 1, 3, 4, 5, 6]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(
            runoff,
            ([0, 0, 2, 0, 0, 2, 0, 1], [0, 1, 3, 4, 6]),
            ([null, null, 2, null, null, 2, null, 1], [7]),
            ([null, null, 3, null, null, 2, null, null], []));
        runoff.Winner.ShouldBe(2);
        runoff.Tie.ShouldBeFalse();

        // Those still in by their last votes, then 7, which went out last, then the five by average place.
        results.Order.ShouldBe([2, 5, 7, 0, 1, 3, 4, 6]);
    }

    [Test]
    public void Count_WhenItemsStillInAreLevelOnVotes_ShouldOrderThemByAveragePlace()
    {
        var one = Count(3, [2, 1, 0]);
        var ten = Count(4, [.. Enumerable.Repeat<int[]>([2, 1, 0, 3], 9), [2, 0, 1, 3]]);

        one.Order.ShouldBe([2, 1, 0]);
        ten.Order.ShouldBe([2, 1, 0, 3]);
        ShouldHaveCounts(ten.Runoff.ShouldNotBeNull(), ([0, 0, 10, 0], []));
    }

    [Test]
    public void Count_WhenItemsGoOutTogether_ShouldOrderThemByAveragePlaceAndListThemAsWritten()
    {
        // A and B get no first choice and go out together. B's places are better than A's.
        var results = Count(4, [2, 1, 0, 3], [3, 1, 0, 2]);

        ShouldHaveCounts(
            results.Runoff.ShouldNotBeNull(),
            ([0, 0, 1, 1], [0, 1]),
            ([null, null, 1, 1], [3]),
            ([null, null, 2, null], []));
        results.Order.ShouldBe([2, 3, 1, 0]);
    }

    [Test]
    public void Count_WhenALaterCountHasNoTie_ShouldStillSayTie()
    {
        var results = Count(
            4,
            [.. Enumerable.Repeat<int[]>([0, 1, 2, 3], 4), .. Enumerable.Repeat<int[]>([1, 0, 2, 3], 4), [2, 0, 1, 3], [3, 2, 0, 1]]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(
            runoff,
            ([4, 4, 1, 1], [3]),
            ([4, 4, 2, null], [2]),
            ([6, 4, null, null], []));
        runoff.Tie.ShouldBeTrue();
    }

    [Test]
    public void Count_WhenOneBallot_ShouldWinInTheFirstCount()
    {
        var results = Count(3, [2, 0, 1]);

        var runoff = results.Runoff.ShouldNotBeNull();
        ShouldHaveCounts(runoff, ([0, 0, 1], []));
        runoff.Winner.ShouldBe(2);
        results.Order.ShouldBe([2, 0, 1]);
    }

    [Test]
    public void Count_WhenOneHasExactlyHalf_ShouldNotWinYet()
    {
        var results = Count(3, [0, 1, 2], [0, 1, 2], [1, 2, 0], [2, 1, 0]);

        var runoff = results.Runoff.ShouldNotBeNull();
        runoff.Counts[0].Votes.ShouldBe([2, 1, 1]);
        runoff.Counts[0].Out.ShouldBe([2]);
        runoff.Counts.Count.ShouldBeGreaterThan(1);
    }

    [Test]
    public void Count_WhenNobodyAnswered_ShouldHaveNoRunoff()
    {
        var results = Count(3);

        results.Runoff.ShouldBeNull();
        results.Order.ShouldBeEmpty();
    }

    [Test]
    public void Count_WhenBallotsAreShuffled_ShouldGiveTheSameResult()
    {
        var random = new Random(1764);
        var ballots = Enumerable.Range(0, 1000).Select(_ => Shuffled(random, Enumerable.Range(0, 8))).ToArray();
        var expected = Count(8, ballots);

        for (var turn = 0; turn < 5; turn++)
        {
            var results = Count(8, Shuffled(random, ballots));

            results.Order.ShouldBe(expected.Order);
            var runoff = results.Runoff.ShouldNotBeNull();
            runoff.Winner.ShouldBe(expected.Runoff!.Winner);
            runoff.Tie.ShouldBe(expected.Runoff.Tie);
            ShouldHaveCounts(runoff, expected.Runoff.Counts.Select(count => (count.Votes.ToArray(), count.Out.ToArray())).ToArray());
        }
    }

    private static T[] Shuffled<T>(Random random, IEnumerable<T> items)
    {
        var shuffled = items.ToArray();
        random.Shuffle(shuffled);
        return shuffled;
    }

    private static void ShouldHaveCounts(QuestionResults.RunoffResult runoff, params (int?[] Votes, int[] Out)[] expected)
    {
        runoff.Counts.Count.ShouldBe(expected.Length);
        for (var i = 0; i < expected.Length; i++)
        {
            runoff.Counts[i].Votes.ShouldBe(expected[i].Votes, $"votes of count {i + 1}");
            runoff.Counts[i].Out.ShouldBe(expected[i].Out, $"out of count {i + 1}");
        }
    }

    private static QuestionResults.Ranking Count(int items, params int[][] ballots)
        => Ranking.Count(Winner, items, ballots).ShouldBeOfType<QuestionResults.Ranking>();
}
