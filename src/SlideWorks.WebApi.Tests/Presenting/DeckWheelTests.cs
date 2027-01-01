using System.Text.Json;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Tests.Presenting;

[TestFixture]
public class DeckWheelTests
{
    private static readonly Guid SlideId = Guid.NewGuid();

    [TestCase("""{"headline":"Who's next?","entries":["Ben","Noor"]}""", false)]
    [TestCase("""{"entries":["Ben","Noor"],"after":"remove"}""", false)]
    [TestCase("""{"entries":["Ben","Noor"],"after":"keep"}""", true)]
    public void Read_WhenTheSlotsAreAWheels_ShouldGiveTheFacts(string slots, bool keeps)
    {
        var wheel = DeckWheel.Read(SlideId, "wheel", slots);

        wheel.ShouldNotBeNull();
        wheel.SlideId.ShouldBe(SlideId);
        wheel.Facts.Entries.ShouldBe(["Ben", "Noor"]);
        wheel.Facts.Keeps.ShouldBe(keeps);
    }

    [TestCase("bullets", """{"entries":["Ben","Noor"]}""")]
    [TestCase("wheel", "not json")]
    [TestCase("wheel", "[]")]
    [TestCase("wheel", "{}")]
    [TestCase("wheel", """{"entries":"Ben"}""")]
    [TestCase("wheel", """{"entries":["Ben",2]}""")]
    [TestCase("wheel", """{"entries":["Ben","Noor"],"after":"drop"}""")]
    [TestCase("wheel", """{"entries":["Ben","Noor"],"after":1}""")]
    public void Read_WhenItIsNoWheel_ShouldGiveNull(string layout, string slots)
    {
        var wheel = DeckWheel.Read(SlideId, layout, slots);

        wheel.ShouldBeNull();
    }

    [Test]
    public void SlideOf_WhenGivenAKeyOfASlide_ShouldReadItBack()
    {
        var key = DeckWheel.KeyOf(SlideId, JsonSerializer.SerializeToElement(new { entries = new[] { "Ben", "Noor" } }));

        var slideId = DeckWheel.SlideOf(key);

        key.ShouldBe(SlideId.ToString("N"));
        slideId.ShouldBe(SlideId);
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("0f8c2f5a")]
    public void SlideOf_WhenItIsNoKey_ShouldGiveNull(string? key)
    {
        var slideId = DeckWheel.SlideOf(key);

        slideId.ShouldBeNull();
    }
}
