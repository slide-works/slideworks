using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

// The optional limit slot of the word-cloud and open-text layouts: a time limit in seconds, 5 to 600.
[TestFixture]
public class OpenResponseLimitSlotTests
{
    [TestCase("word-cloud", "4", "word-cloud.limit: at least 5")]
    [TestCase("word-cloud", "601", "word-cloud.limit: at most 600")]
    [TestCase("open-text", "0", "open-text.limit: at least 5")]
    [TestCase("open-text", "601", "open-text.limit: at most 600")]
    [TestCase("open-text", "30.5", "open-text.limit: expected a whole number")]
    [TestCase("word-cloud", "\"30\"", "word-cloud.limit: expected a whole number")]
    public void Validate_WhenLimitIsOutOfRange_ShouldNameTheSlot(string layout, string limit, string error)
    {
        var result = Validate(layout, $$"""{ "question": "Q", "limit": {{limit}} }""");

        result.Errors.ShouldBe([error]);
    }

    [TestCase("word-cloud", """{ "question": "Q" }""")]
    [TestCase("word-cloud", """{ "question": "Q", "limit": null }""")]
    [TestCase("word-cloud", """{ "question": "Q", "limit": 5 }""")]
    [TestCase("open-text", """{ "question": "Q" }""")]
    [TestCase("open-text", """{ "question": "Q", "limit": 600 }""")]
    public void Validate_WhenLimitIsAbsentOrInRange_ShouldAccept(string layout, string slots)
    {
        var result = Validate(layout, slots);

        result.Errors.ShouldBeEmpty();
    }

    private static SlideValidationResult Validate(string layout, string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate(layout, document.RootElement);
    }
}
