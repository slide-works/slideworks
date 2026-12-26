using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class GuessBinsTests
{
    [Test]
    public void Of_WhenZeroToFiveHundred_ShouldBeTwentyBinsOfTwentyFive()
    {
        var bins = GuessBins.Of(0, 500, [0, 24, 25, 499, 500]);

        bins.Count.ShouldBe(20);
        bins.Select(bin => bin.From).ShouldBe(Enumerable.Range(0, 20).Select(i => i * 25));
        bins.Select(bin => bin.To).ShouldBe(Enumerable.Range(1, 20).Select(i => i * 25));
        bins[0].Count.ShouldBe(2);
        bins[1].Count.ShouldBe(1);
        bins[19].Count.ShouldBe(2);
        bins.Sum(bin => bin.Count).ShouldBe(5);
    }

    [Test]
    public void Of_WhenZeroToOne_ShouldBeTwoBins()
    {
        GuessBins.Of(0, 1, [1, 1, 0]).ShouldBe([new(0, 0, 1), new(1, 1, 2)]);
    }

    [Test]
    public void Of_WhenTwentyWholeNumbers_ShouldBeOneBinEach()
    {
        var bins = GuessBins.Of(5, 24, []);

        bins.Count.ShouldBe(20);
        bins.ShouldAllBe(bin => bin.From == bin.To);
    }

    [Test]
    public void Of_WhenTwentyOneWholeNumbers_ShouldEndWithABinThatHoldsBothEnds()
    {
        var bins = GuessBins.Of(0, 20, [19, 20]);

        bins.Count.ShouldBe(20);
        bins[^1].ShouldBe(new(19, 20, 2));
    }

    [Test]
    public void Of_WhenTheWidthDoesNotDivideTheRange_ShouldEndWithANarrowerBin()
    {
        var bins = GuessBins.Of(0, 41, [41]);

        bins.Count.ShouldBe(9);
        bins[^1].ShouldBe(new(40, 41, 1));
        bins[0].ShouldBe(new(0, 5, 0));
    }

    [Test]
    public void Of_WhenZeroToABillion_ShouldBeTwentyWideBins()
    {
        var bins = GuessBins.Of(0, 1_000_000_000, [0, 1_000_000_000]);

        bins.Count.ShouldBe(20);
        bins[0].ShouldBe(new(0, 50_000_000, 1));
        bins[^1].ShouldBe(new(950_000_000, 1_000_000_000, 1));
    }
}
