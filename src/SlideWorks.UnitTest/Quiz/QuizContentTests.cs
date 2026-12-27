using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.UnitTest.Quiz;

// What a quiz slide's slots say (C4).
[TestFixture]
public class QuizContentTests
{
    [Test]
    public void Of_WhenTrueFalse_ShouldHaveTwoOptions()
    {
        var content = QuizContent.Of("""{"title":"On-call","questions":[{"question":"A page can wait.","kind":"true-false","leaderboard":true}]}""");

        var question = content.Questions.ShouldHaveSingleItem();
        question.Kind.ShouldBe(QuizQuestionKind.TrueFalse);
        question.Options.ShouldBe(["", ""]);
        question.Leaderboard.ShouldBeTrue();
    }

    [Test]
    public void Of_WhenKindAndLeaderboardAreLeftOut_ShouldBeAPickWithoutOne()
    {
        var content = QuizContent.Of("""{"title":"On-call","questions":[{"question":"Who is paged?","options":["The primary","Everyone"]}]}""");

        content.Title.ShouldBe("On-call");
        var question = content.Questions.ShouldHaveSingleItem();
        question.Question.ShouldBe("Who is paged?");
        question.Kind.ShouldBe(QuizQuestionKind.Pick);
        question.Options.ShouldBe(["The primary", "Everyone"]);
        question.Leaderboard.ShouldBeFalse();
    }
}
