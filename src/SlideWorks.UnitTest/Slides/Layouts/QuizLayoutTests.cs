using System.Text.Json;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Translations;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class QuizLayoutTests
{
    private const string PICK = """{ "question": "Who do you page?", "options": ["Primary", "Team"] }""";

    [Test]
    public void Validate_WhenTwoOptionsMatch_ShouldNameTheSecond()
    {
        var errors = Errors("""{ "question": "q", "options": ["The primary", " the PRIMARY ", "Nobody"] }""", PICK);

        errors.ShouldBe(["quiz.questions[0].options[1]: the same text as options[0]; each answer needs its own text"]);
    }

    [Test]
    public void Validate_WhenTheLastQuestionHasALeaderboard_ShouldSayWhy()
    {
        var errors = Errors(PICK, """{ "question": "q", "kind": "true-false", "leaderboard": true }""");

        errors.ShouldBe(["quiz.questions[1].leaderboard: the winners follow the last question"]);
    }

    [Test]
    public void Validate_WhenTrueFalseHasOptions_ShouldBeRefused()
    {
        var errors = Errors("""{ "question": "q", "kind": "true-false", "options": ["True", "False"] }""");

        errors.ShouldBe(["quiz.questions[0].options: leave it out for a true-false question, whose answers are True and False"]);
    }

    [TestCase("""{ "question": "q" }""")]
    [TestCase("""{ "question": "q", "kind": "pick", "options": null }""")]
    public void Validate_WhenAPickHasNoOptions_ShouldBeRefused(string question)
    {
        Errors(question).ShouldBe(["quiz.questions[0].options: required for a pick question: 2 to 4 answers"]);
    }

    [TestCase("""{ "question": "q", "kind": "true-false", "leaderboard": false }""")]
    [TestCase("""{ "question": "q", "kind": "true-false", "options": null }""")]
    public void Validate_WhenOneQuestion_ShouldAcceptIt(string question)
    {
        Errors(question).ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenRevealIsSent_ShouldBeAnUnknownField()
    {
        using var slots = JsonDocument.Parse($$"""{ "title": "t", "questions": [{{PICK}}], "reveal": "one-by-one" }""");

        SlideValidator.Validate("quiz", slots.RootElement).Errors.ShouldBe(["quiz.reveal: unknown field"]);
    }

    [Test]
    public void Validate_WhenACorrectAnswerIsSentAsASlot_ShouldBeRefused()
    {
        Errors("""{ "question": "q", "options": ["a", "b"], "correct": 1 }""")
            .ShouldBe(["quiz.questions[0].correct: unknown field"]);
    }

    [Test]
    public void Validate_WhenLeaderboardIsNotTrueOrFalse_ShouldBeRefused()
    {
        Errors("""{ "question": "q", "kind": "true-false", "leaderboard": "yes" }""", PICK)
            .ShouldBe(["quiz.questions[0].leaderboard: expected true or false"]);
    }

    [Test]
    public void TranslatableLines_WhenAQuiz_ShouldBeItsTitleQuestionsAndOptions()
    {
        using var slots = JsonDocument.Parse($$"""
            { "title": "t", "questions": [{ "question": "q", "options": ["a", "b"], "leaderboard": true }, { "question": "r", "kind": "true-false" }] }
            """);

        var lines = TranslatableLines.Of(LayoutCatalogue.Find("quiz")!, slots.RootElement);

        lines.Select(l => l.Path).ShouldBe(["/title", "/questions/0/question", "/questions/0/options/0", "/questions/0/options/1", "/questions/1/question"]);
    }

    private static IReadOnlyList<string> Errors(params string[] questions)
    {
        using var slots = JsonDocument.Parse($$"""{ "title": "t", "questions": [{{string.Join(",", questions)}}] }""");
        return SlideValidator.Validate("quiz", slots.RootElement).Errors;
    }
}
