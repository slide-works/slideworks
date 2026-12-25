using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class PointsLayoutTests
{
    [Test]
    public void Validate_WhenVotingIsUnknown_ShouldBeRefused()
    {
        var result = Validate("""{ "question": "What first?", "options": ["Tests", "Builds"], "voting": "ranked" }""");

        result.Errors.ShouldBe(["points.voting: expected one of 'points', 'quadratic' (got 'ranked')"]);
    }

    [Test]
    public void Validate_WhenTwoOptionsMatch_ShouldNameTheSecond()
    {
        var result = Validate("""{ "question": "What first?", "options": ["Tests", "TESTS"] }""");

        result.Errors.ShouldBe(["points.options[1]: the same text as options[0]; each option needs its own text"]);
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("points", document.RootElement);
    }
}
