using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class PinLayoutTests
{
    [Test]
    public void Validate_WhenThePictureIsMissing_ShouldNameImage()
    {
        var result = Validate("""{ "question": "Where do you lose the most time?" }""");

        result.Errors.ShouldBe(["pin.image: required"]);
    }

    [Test]
    public void Validate_WhenThereIsAPicture_ShouldNameItForTheImageCheck()
    {
        var result = Validate("""{ "question": "Q", "image": { "image": "img_sample0001", "alt": "A story map" } }""");

        result.ImageIds.ShouldBe(["img_sample0001"]);
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("pin", document.RootElement);
    }
}
