using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class RankingLayoutTests
{
    [Test]
    public void Validate_WhenTwoItems_ShouldBeRefused()
    {
        var result = Validate("""{ "question": "What first?", "items": ["Tests", "Builds"] }""");

        result.Errors.ShouldBe(["ranking.items: at least 3 items"]);
    }

    [Test]
    public void Validate_WhenTwoItemsMatch_ShouldNameTheSecond()
    {
        var result = Validate("""{ "question": "What first?", "items": ["Tests", "Builds", "tests "] }""");

        result.Errors.ShouldBe(["ranking.items[2]: the same text as items[0]; each item needs its own text"]);
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("ranking", document.RootElement);
    }
}
