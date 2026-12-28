using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class TimerLayoutTests
{
    // 1680 px at 38 px holds 78 average characters of body text.
    private const int ONE_LINE = 78;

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
    public void Validate_WhenALineFitsOneLine_ShouldAccept(string slot)
    {
        Validate(With(slot, new string('a', ONE_LINE))).Errors.ShouldBeEmpty();
    }

    [TestCase("instruction")]
    [TestCase("done")]
    public void Validate_WhenALineWrapsToTwo_ShouldRefuse(string slot)
    {
        Validate(With(slot, new string('a', ONE_LINE + 1))).Errors
            .ShouldBe([$"timer.{slot}: too much text to fit on one line (it wraps to about 2); shorten it"]);
    }

    [TestCase("instruction")]
    [TestCase("done")]
    public void Validate_WhenALineIsOver90_ShouldRefuseItsLength(string slot)
    {
        Validate(With(slot, new string('a', 91))).Errors.ShouldContain(e => e.StartsWith($"timer.{slot}: at most 90 characters", StringComparison.Ordinal));
    }

    [Test]
    public void Validate_WhenALineIsFewerButWideCapitals_ShouldRefuse()
    {
        Validate(With("instruction", new string('W', 60))).Errors
            .ShouldHaveSingleItem().ShouldStartWith("timer.instruction: too much text to fit on one line");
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

    private static SlideValidationResult Validate(object slots)
    {
        using var document = JsonDocument.Parse(JsonSerializer.Serialize(slots));
        return SlideValidator.Validate("timer", document.RootElement);
    }
}
