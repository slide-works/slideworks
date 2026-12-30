using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class TimerLayoutTests
{
    // The slot's limit, which is also what 1680 px at 38 px holds of average characters in the built-in body font.
    private const int LINE_MAX = 78;

    [Test]
    public void Validate_WhenOnlyTheHeadline_ShouldAccept()
    {
        Validate(new { headline = "Group work" }).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTheHeadlineIsLeftOut_ShouldRefuse()
    {
        Validate(new { instruction = "Pairs." }).Errors.ShouldBe(["timer.headline: required"]);
    }

    [Test]
    public void Validate_WhenTheHeadlineIs24_ShouldAccept()
    {
        Validate(new { headline = new string('a', 24) }).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTheHeadlineIs25_ShouldRefuse()
    {
        Validate(new { headline = new string('a', 25) }).Errors.ShouldHaveSingleItem().ShouldStartWith("timer.headline: at most 24 characters");
    }

    [TestCase("กลุ่มทำงานร่วมกันเขียนกฎ")]
    [TestCase("Gruppenarbeit für alle!!")]
    [TestCase("WWWWWWWWWWWWWWWWWWWWWWWW")]
    public void Validate_WhenTheHeadlineIs24WideThaiOrGermanCharacters_ShouldAccept(string headline)
    {
        Validate(new { headline }).Errors.ShouldBeEmpty();
    }

    [TestCase("instruction")]
    [TestCase("done")]
    public void Validate_WhenALineIs78_ShouldAccept(string slot)
    {
        Validate(With(slot, new string('a', LINE_MAX))).Errors.ShouldBeEmpty();
    }

    [TestCase("instruction")]
    [TestCase("done")]
    public void Validate_WhenALineIs79_ShouldRefuseItsLength(string slot)
    {
        Validate(With(slot, new string('a', LINE_MAX + 1))).Errors
            .ShouldHaveSingleItem().ShouldStartWith($"timer.{slot}: at most 78 characters");
    }

    [TestCase("instruction")]
    [TestCase("done")]
    public void Validate_WhenALineIsShortEnoughButWideCapitals_ShouldRefuse(string slot)
    {
        Validate(With(slot, new string('W', 60))).Errors
            .ShouldHaveSingleItem().ShouldStartWith($"timer.{slot}: too much text to fit on one line");
    }

    // A custom look's large body font (0.7 em) holds about 63 characters of the line.
    [TestCase("instruction")]
    [TestCase("done")]
    public void Validate_WhenTheLooksBodyFontIsWide_ShouldRefuseALineThatFitsTheBuiltInFont(string slot)
    {
        var slots = With(slot, new string('a', 70));
        Validate(slots).Errors.ShouldBeEmpty();

        Validate(slots, new FitWidths(0.7, 0.56, 0.56)).Errors
            .ShouldBe([$"timer.{slot}: too much text to fit on one line (it wraps to about 2); shorten it"]);
    }

    [Test]
    public void Definition_WhenRead_ShouldBeDarkWithoutSteps()
    {
        var definition = LayoutCatalogue.Find("timer")!;

        definition.Surface.ShouldBe(LayoutSurface.Dark);
        definition.Steps.ShouldBeNull();
        definition.Tracker.ShouldBeTrue();
    }

    private static Dictionary<string, string> With(string slot, string value) => new() { ["headline"] = "Group work", [slot] = value };

    private static SlideValidationResult Validate(object slots, FitWidths? widths = null)
    {
        using var document = JsonDocument.Parse(JsonSerializer.Serialize(slots));
        return SlideValidator.Validate(LayoutCatalogue.Find("timer")!, document.RootElement, widths ?? FitWidths.Default);
    }
}
