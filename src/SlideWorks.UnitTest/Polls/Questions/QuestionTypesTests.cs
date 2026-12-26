using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.UnitTest.Polls.Questions;

[TestFixture]
public class QuestionTypesTests
{
    [Test]
    public void Find_WhenLayoutIsPoll_ShouldBeNull()
    {
        QuestionTypes.Find("poll").ShouldBeNull();
    }

    [TestCase("scales")]
    [TestCase("ranking")]
    [TestCase("points")]
    public void Find_WhenLayoutIsQuestion_ShouldBeItsTypeWithLiveResults(string layout)
    {
        var type = QuestionTypes.Find(layout);

        type.ShouldNotBeNull();
        type.Layout.ShouldBe(layout);
        type.DefaultResults.ShouldBe(PollResults.Live);
    }

    [TestCase("grid")]
    [TestCase("guess")]
    [TestCase("pin")]
    public void Find_WhenLayoutIsReleaseTwosQuestion_ShouldShowResultsAfterClose(string layout)
    {
        var type = QuestionTypes.Find(layout);

        type.ShouldNotBeNull();
        type.Layout.ShouldBe(layout);
        type.DefaultResults.ShouldBe(PollResults.AfterClose);
        QuestionTypes.RunsRounds(layout).ShouldBeTrue();
    }

    [TestCase("poll")]
    [TestCase("scales")]
    [TestCase("ranking")]
    [TestCase("points")]
    public void RunsRounds_WhenLayoutIsPollOrQuestion_ShouldBeTrue(string layout)
    {
        QuestionTypes.RunsRounds(layout).ShouldBeTrue();
    }

    [TestCase("qa")]
    [TestCase("word-cloud")]
    [TestCase("open-text")]
    public void RunsRounds_WhenLayoutIsQaOrWordCloudOrOpenText_ShouldBeFalse(string layout)
    {
        QuestionTypes.RunsRounds(layout).ShouldBeFalse();
    }
}
