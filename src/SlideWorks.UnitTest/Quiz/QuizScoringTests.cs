using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.UnitTest.Quiz;

[TestFixture]
public class QuizScoringTests
{
    [Test]
    public void Speed_WhenRightAfterThreeSeconds_ShouldBe850()
    {
        QuizScoring.Points(QuizScoringMode.Speed, 1, 3_000, 20_000).ShouldBe(850);
    }

    [TestCase(20_000)]
    [TestCase(20_001)]
    public void Speed_AtTheLimit_ShouldBeZero(int elapsedMs)
    {
        QuizScoring.Points(QuizScoringMode.Speed, 1, elapsedMs, 20_000).ShouldBe(0);
    }

    [Test]
    public void Speed_WhenTimeWasAdded_ShouldUseTheNewLimit()
    {
        QuizScoring.Points(QuizScoringMode.Speed, 1, 15_000, 30_000).ShouldBe(500);
    }

    [TestCase(9_990, 501)]
    [TestCase(9_970, 502)]
    public void Speed_WhenHalfAPoint_ShouldRoundAwayFromZero(int elapsedMs, int expected)
    {
        QuizScoring.Points(QuizScoringMode.Speed, 1, elapsedMs, 20_000).ShouldBe(expected);
    }

    [TestCase(QuizScoringMode.Speed)]
    [TestCase(QuizScoringMode.Accuracy)]
    public void Points_WhenWrong_ShouldBeZero(QuizScoringMode scoring)
    {
        QuizScoring.Points(scoring, 0, 100, 20_000).ShouldBe(0);
    }

    [TestCase(0)]
    [TestCase(59_999)]
    [TestCase(60_000)]
    public void Accuracy_ShouldNotDependOnTime(int elapsedMs)
    {
        QuizScoring.Points(QuizScoringMode.Accuracy, 1, elapsedMs, 60_000).ShouldBe(1000);
    }
}
