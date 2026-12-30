using System.Text.Json;
using SlideWorks.Core.Slides;

namespace SlideWorks.UnitTest.Slides;

// The headline and kicker beside a timer's ring keep to 1240 px (SW-614 C1, C5). At 48 px that holds 46 average
// characters a line, so 24 capital Ws; the kicker holds 44 of them on its one row.
[TestFixture]
public class HeadingBesideTimerTests
{
    [Test]
    public void Validate_WhenTheHeadlineFillsTwoLinesBesideTheTimer_ShouldAccept()
    {
        Validate("bullets", Bullets(headline: new string('W', 48)), Timer()).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenHeadlineFitsOnlyWithoutATimer_ShouldRefuse()
    {
        var slots = Bullets(headline: new string('W', 49));

        Validate("bullets", slots, null).Errors.ShouldBeEmpty();
        Validate("bullets", slots, Timer()).Errors.ShouldHaveSingleItem()
            .ShouldBe("bullets.headline: headline: too much text to fit in 2 lines beside the timer (it wraps to about 3 even at the smallest size); shorten it");
    }

    [Test]
    public void Validate_WhenTheKickerFillsItsRowBesideTheTimer_ShouldAccept()
    {
        Validate("bullets", Bullets(kicker: new string('W', 44)), Timer()).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenKickerFitsOnlyWithoutATimer_ShouldRefuse()
    {
        var slots = Bullets(kicker: new string('W', 45));

        Validate("bullets", slots, null).Errors.ShouldBeEmpty();
        Validate("bullets", slots, Timer()).Errors.ShouldHaveSingleItem()
            .ShouldBe("bullets.kicker: kicker: too much text to fit on one line beside the timer; shorten it");
    }

    // The kicker fits its row on a slide without a timer, and would not beside one. The refusal of the timer is all the
    // agent is told: advice to shorten the kicker "beside the timer" would be wrong.
    [Test]
    public void Validate_WhenAQuoteWithALongKickerHasATimer_ShouldRefuseTheTimerAlone()
    {
        var slots = $$"""{"kicker":"{{new string('W', 45)}}","quote":"Ship it.","attribution":"Sam Rivera"}""";

        Validate("quote", slots, null).Errors.ShouldBeEmpty();
        Validate("quote", slots, Timer()).Errors.ShouldHaveSingleItem().ShouldStartWith("timer: a quote slide can't hold one", Case.Sensitive);
    }

    // A template's own layout can't hold a timer, whatever it is called.
    [TestCase("agenda")]
    [TestCase("bullets")]
    public void Validate_WhenATemplatesOwnLayoutWithALongHeadlineHasATimer_ShouldRefuseTheTimerAlone(string name)
    {
        var definition = new LayoutDefinition(name, "A template's own.", LayoutSurface.Light, [new SlotField("headline", new TextSlot(100), true), new SlotField("kicker", new TextSlot(100), false)]);
        using var slots = JsonDocument.Parse($$"""{"headline":"{{new string('W', 49)}}","kicker":"{{new string('W', 45)}}"}""");

        SlideValidator.Validate(definition, slots.RootElement, FitWidths.Default).Errors.ShouldBeEmpty();
        SlideValidator.Validate(definition, slots.RootElement, FitWidths.Default, timer: Timer()).Errors.ShouldHaveSingleItem()
            .ShouldStartWith($"timer: a {name} slide can't hold one", Case.Sensitive);
    }

    [Test]
    public void Validate_WhenHeadlineAndKickerAreShort_ShouldAcceptWithAndWithoutATimer()
    {
        var slots = Bullets(headline: "Write the check before the agent runs", kicker: "Lab 1");

        Validate("bullets", slots, null).Errors.ShouldBeEmpty();
        Validate("bullets", slots, Timer()).Errors.ShouldBeEmpty();
    }

    // A template whose fonts run wider than the built-in ones: 0.7 em, so 19 Ws a headline line.
    [TestCase(38, true)]
    [TestCase(39, false)]
    public void Validate_WhenTheTemplateHasItsOwnHeadWidths_ShouldWrapWithThem(int letters, bool fits)
    {
        var result = Validate("bullets", Bullets(headline: new string('W', letters)), Timer(), new FitWidths(0.56, 0.7, 0.56));

        result.IsValid.ShouldBe(fits);
    }

    [TestCase(37, true)]
    [TestCase(38, false)]
    public void Validate_WhenTheTemplateHasItsOwnBodyWidths_ShouldWrapTheKickerWithThem(int letters, bool fits)
    {
        var result = Validate("bullets", Bullets(kicker: new string('W', letters)), Timer(), new FitWidths(0.7, 0.56, 0.56));

        result.IsValid.ShouldBe(fits);
    }

    [Test]
    public void Validate_WhenTheSlideIsTheTimerLayout_ShouldKeepTheFullWidth()
    {
        var definition = new LayoutDefinition("timer", "A countdown.", LayoutSurface.Dark, [new SlotField("headline", new TextSlot(100), true)]);
        using var slots = JsonDocument.Parse($$"""{ "headline": "{{new string('W', 49)}}" }""");

        SlideValidator.Validate(definition, slots.RootElement, FitWidths.Default, timer: Timer() with { Label = null }).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenAnImageBelowHeadlineIsTooLongBesideTheTimer_ShouldRefuse()
    {
        var slots = $$"""{ "headline": "{{new string('W', 49)}}", "image": { "image": "img_sample0001", "alt": "A diagram" } }""";

        Validate("image", slots, Timer()).Errors.ShouldHaveSingleItem().ShouldContain("beside the timer", Case.Sensitive);
    }

    [Test]
    public void Validate_WhenAnImageRightHasATimer_ShouldRefuseTheTimerAndNotTheNarrowColumnTwice()
    {
        var slots = """{ "headline": "Short", "image": { "image": "img_sample0001", "alt": "A diagram" }, "position": "right" }""";

        Validate("image", slots, Timer()).Errors.ShouldHaveSingleItem()
            .ShouldStartWith("timer: an image slide with position \"right\"", Case.Sensitive);
    }

    [TestCase("""{ "headline": "Short", "items": [{ "text": "t" }], "position": 3 }""")]
    [TestCase("""{ "headline": "Short", "image": { "image": "img_sample0001", "alt": "A diagram" }, "position": 3 }""")]
    public void Validate_WhenPositionIsNotText_ShouldLeaveItToTheSlotRules(string slots)
    {
        var layout = slots.Contains("image", StringComparison.Ordinal) ? "image" : "bullets";

        Validate(layout, slots, Timer()).Errors.ShouldHaveSingleItem().ShouldStartWith($"{layout}.position: ", Case.Sensitive);
    }

    [Test]
    public void Validate_WhenASlotTextIsNotValidUtf16_ShouldRefuseTheSlotsAlone()
    {
        Validate("bullets", Bullets(headline: "\\ud83d"), Timer()).Errors.ShouldHaveSingleItem().ShouldBe("slots: text is not valid UTF-16");
    }

    private static SlideTimer Timer() => new(1500, "Lab 1", SlideTimerStart.OnArrival, null, false);

    private static string Bullets(string? headline = null, string? kicker = null) =>
        $$"""{ {{(kicker is null ? "" : $"\"kicker\": \"{kicker}\",")}} "headline": "{{headline ?? "Short"}}", "items": [{ "text": "t" }] }""";

    private static SlideValidationResult Validate(string layout, string slots, SlideTimer? timer, FitWidths? widths = null)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate(LayoutCatalogue.Find(layout)!, document.RootElement, widths ?? FitWidths.Default, timer: timer);
    }
}
