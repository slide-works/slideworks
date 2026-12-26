using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class GridLayoutTests
{
    private const string ITEMS = """ "question": "Where should each idea go?", "items": ["Faster builds", "Smaller changes"] """;
    private const string AXES = """ "x": ["Low effort", "High effort"], "y": ["Low value", "High value"] """;

    [TestCase("""["Low effort"]""", "grid.x: at least 2 items")]
    [TestCase("""["Low", "Middle", "High"]""", "grid.x: at most 2 items")]
    public void Validate_WhenAnAxisHasOneLabel_ShouldNameTheAxis(string labels, string error)
    {
        var result = Validate($$"""{ {{ITEMS}}, "x": {{labels}}, "y": ["Low value", "High value"] }""");

        result.Errors.ShouldBe([error]);
    }

    [Test]
    public void Validate_WhenBothAxesHaveTwoLabels_ShouldAccept()
    {
        var result = Validate($$"""{ {{ITEMS}}, {{AXES}} }""");

        result.Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTwoIdeasMatch_ShouldNameTheSecond()
    {
        var result = Validate($$"""{ "question": "Q", "items": ["Faster builds", " faster BUILDS "], {{AXES}} }""");

        result.Errors.ShouldBe(["grid.items[1]: the same text as items[0]; each idea needs its own text"]);
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("grid", document.RootElement);
    }
}
