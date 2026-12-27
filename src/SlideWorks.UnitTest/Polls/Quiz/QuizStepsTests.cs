using System.Text.Json;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Slides;
using SlideWorks.UnitTest.Slides;

namespace SlideWorks.UnitTest.Polls.Quiz;

[TestFixture]
public class QuizStepsTests
{
    private static IEnumerable<TestCaseData> Samples() =>
        Read().GetProperty("cases").EnumerateArray()
            .Select(c => new TestCaseData(c).SetArgDisplayNames(c.GetProperty("name").GetString()!));

    [TestCaseSource(nameof(Samples))]
    public void Of_WhenEachSample_ShouldMatchTheFile(JsonElement sample)
    {
        var steps = QuizSteps.Of(sample.GetProperty("slots"));

        var expected = sample.GetProperty("steps").EnumerateArray().Select(s => new QuizStep(
            Enum.Parse<QuizStepStage>(s.GetProperty("stage").GetString()!, ignoreCase: true),
            s.GetProperty("question") is { ValueKind: JsonValueKind.Number } question ? question.GetInt32() : null,
            s.GetProperty("revealed").GetInt32()));
        steps.ShouldBe(expected);
        SlideSteps.Count("quiz", sample.GetProperty("slots")).ShouldBe(Math.Max(0, sample.GetProperty("steps").GetArrayLength() - 1));
    }

    [Test]
    public void Count_WhenThereIsNoReveal_ShouldStillCount()
    {
        using var slots = JsonDocument.Parse("""{ "title": "t", "questions": [{ "question": "q", "options": ["a", "b"] }] }""");

        SlideValidator.Validate("quiz", slots.RootElement).Errors.ShouldBeEmpty();
        SlideSteps.Count("quiz", slots.RootElement).ShouldBe(5);
    }

    private static JsonElement Read()
    {
        using var document = JsonDocument.Parse(File.ReadAllText(ContractFiles.PathOf("quiz-steps.json")));
        return document.RootElement.Clone();
    }
}
