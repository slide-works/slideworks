using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class GuessLayoutTests
{
    [TestCase(10, 10)]
    [TestCase(10, 9)]
    public void Validate_WhenHighestIsNotAboveLowest_ShouldBeRefused(int lowest, int highest)
    {
        var result = Validate($$"""{ "question": "Q", "lowest": {{lowest}}, "highest": {{highest}} }""");

        result.Errors.ShouldBe(["guess.highest: must be above lowest"]);
    }

    [TestCase("""{ "question": "Q", "lowest": 0, "highest": 1 }""")]
    [TestCase("""{ "question": "Q", "lowest": 0.0, "highest": 1e9 }""")]
    public void Validate_WhenTheRangeIsInBounds_ShouldAccept(string slots)
    {
        var result = Validate(slots);

        result.Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTheAnswerIsASlot_ShouldBeRefused()
    {
        var result = Validate("""{ "question": "Q", "lowest": 0, "highest": 10, "answer": 4 }""");

        result.Errors.ShouldBe(["guess.answer: unknown field"]);
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("guess", document.RootElement);
    }
}
