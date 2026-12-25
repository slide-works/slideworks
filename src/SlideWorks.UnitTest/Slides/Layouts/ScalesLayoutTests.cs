using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class ScalesLayoutTests
{
    [Test]
    public void Validate_WhenElevenSteps_ShouldNameMax()
    {
        var result = Validate("""{ "question": "How ready are we?", "statements": ["We ship weekly"], "min": 0, "max": 10 }""");

        result.Errors.ShouldBe(["scales.max: gives 11 steps from min; use 3 to 10"]);
    }

    [TestCase("""{ "question": "Q", "statements": ["A"], "max": 2 }""", "scales.max: gives 2 steps from min; use 3 to 10")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "min": 1, "max": 11 }""", "scales.max: at most 10")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "min": 2 }""", "scales.min: at most 1")]
    public void Validate_WhenScaleIsOutOfRange_ShouldBeRefused(string slots, string error)
    {
        var result = Validate(slots);

        result.Errors.ShouldBe([error]);
    }

    [TestCase("""{ "question": "Q", "statements": ["A"] }""")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "min": 1, "max": 10 }""")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "min": 0, "max": 9.0 }""")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "min": 0, "max": 2 }""")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "max": 10.0 }""")]
    [TestCase("""{ "question": "Q", "statements": ["A"], "max": 1e1 }""")]
    public void Validate_WhenScaleHasThreeToTenSteps_ShouldAccept(string slots)
    {
        var result = Validate(slots);

        result.Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTwoStatementsMatch_ShouldNameTheSecond()
    {
        var result = Validate("""{ "question": "Q", "statements": ["We ship weekly", "  we SHIP weekly "] }""");

        result.Errors.ShouldBe(["scales.statements[1]: the same text as statements[0]; each statement needs its own text"]);
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("scales", document.RootElement);
    }
}
