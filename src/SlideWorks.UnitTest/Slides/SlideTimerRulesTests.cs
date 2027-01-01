using System.Text.Json;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Slides.Layouts;

namespace SlideWorks.UnitTest.Slides;

// Reading the timer argument, and which slides can hold one (SW-614 C1).
[TestFixture]
public class SlideTimerRulesTests
{
    private const string NOT_AN_OBJECT = "timer: must be an object such as {\"minutes\": 25, \"label\": \"Lab 1\"}, or null for none";
    private const string LENGTH = "timer: must be 10 seconds to 3 hours; give minutes, seconds or both";
    private const string LABEL = "timer.label: at most 24 characters, on one line";
    private const string MINUTES = "timer.minutes: must be a whole number from 0 to 180";
    private const string SECONDS = "timer.seconds: must be a whole number from 0 to 10800";
    private const string START = "timer.start: must be \"onArrival\" or \"manual\"";
    private const string WARN = "timer.warn: must be whole seconds, from 5 to the timer's length";
    private const string CHIME = "timer.chime: must be true or false";

    [TestCase("5")]
    [TestCase("\"25 minutes\"")]
    [TestCase("[25]")]
    [TestCase("true")]
    public void Read_WhenNotAnObject_ShouldRefuse(string json)
    {
        Errors(json).ShouldHaveSingleItem().ShouldBe(NOT_AN_OBJECT);
    }

    [Test]
    public void Read_WhenAFieldIsUnknown_ShouldNameItAndTheKnownOnes()
    {
        Errors("""{ "minutes": 5, "colour": "red" }""")
            .ShouldHaveSingleItem().ShouldBe("timer.colour: unknown field (known: minutes, seconds, label, start, warn, chime)");
    }

    [TestCase("""{ "minutes": 181 }""", MINUTES)]
    [TestCase("""{ "minutes": -1, "seconds": 90 }""", MINUTES)]
    [TestCase("""{ "minutes": 1.5 }""", MINUTES)]
    [TestCase("""{ "minutes": "25" }""", MINUTES)]
    [TestCase("""{ "seconds": 10801 }""", SECONDS)]
    [TestCase("""{ "seconds": -5, "minutes": 1 }""", SECONDS)]
    [TestCase("""{ "seconds": 30.5 }""", SECONDS)]
    [TestCase("""{ "seconds": 9 }""", LENGTH)]
    [TestCase("""{ "minutes": 180, "seconds": 1 }""", LENGTH)]
    [TestCase("""{}""", LENGTH)]
    [TestCase("""{ "minutes": 5, "label": "Lab 1\nLab 2" }""", LABEL)]
    [TestCase("""{ "minutes": 5, "label": "a\u2028b" }""", LABEL)]
    [TestCase("""{ "minutes": 5, "label": "a\tb" }""", LABEL)]
    [TestCase("""{ "minutes": 5, "label": 1 }""", LABEL)]
    [TestCase("""{ "minutes": 5, "label": "abcdefghijklmnopqrstuvwxy" }""", LABEL)]
    [TestCase("""{ "minutes": 5, "start": "onarrival" }""", START)]
    [TestCase("""{ "minutes": 5, "start": 1 }""", START)]
    [TestCase("""{ "minutes": 5, "warn": 4 }""", WARN)]
    [TestCase("""{ "minutes": 5, "warn": 301 }""", WARN)]
    [TestCase("""{ "minutes": 5, "warn": 30.5 }""", WARN)]
    [TestCase("""{ "minutes": 5, "warn": "30" }""", WARN)]
    [TestCase("""{ "minutes": 5, "chime": "yes" }""", CHIME)]
    [TestCase("""{ "minutes": 5, "chime": 1 }""", CHIME)]
    public void Read_WhenAFieldBreaksItsRule_ShouldRefuseWithItsText(string json, string expected)
    {
        var reading = Read(json);

        reading.Timer.ShouldBeNull();
        reading.Errors.ShouldHaveSingleItem().ShouldBe(expected);
    }

    [TestCase("""{ "seconds": 10 }""", 10)]
    [TestCase("""{ "seconds": 10800 }""", 10800)]
    [TestCase("""{ "minutes": 180 }""", 10800)]
    [TestCase("""{ "minutes": 1, "seconds": 30 }""", 90)]
    [TestCase("""{ "minutes": 25.0 }""", 1500)]
    [TestCase("""{ "minutes": null, "seconds": 45 }""", 45)]
    public void Read_WhenTheLengthIsInRange_ShouldAddMinutesAndSeconds(string json, int seconds)
    {
        Read(json).Timer.ShouldNotBeNull().Seconds.ShouldBe(seconds);
    }

    [Test]
    public void Read_WhenOnlyALengthIsGiven_ShouldDefaultTheRest()
    {
        Read("""{ "minutes": 25 }""").Timer.ShouldBe(new SlideTimer(1500, null, SlideTimerStart.OnArrival, null, false));
    }

    [Test]
    public void Read_WhenEveryFieldIsGiven_ShouldKeepThemAll()
    {
        Read("""{ "minutes": 25, "label": "  Lab 1  ", "start": "manual", "warn": 1500, "chime": true }""").Timer
            .ShouldBe(new SlideTimer(1500, "Lab 1", SlideTimerStart.Manual, 1500, true));
    }

    [TestCase("""{ "minutes": 5, "label": "   " }""")]
    [TestCase("""{ "minutes": 5, "label": "" }""")]
    [TestCase("""{ "minutes": 5, "label": "\u200B" }""")]
    [TestCase("""{ "minutes": 5, "label": null }""")]
    public void Read_WhenTheLabelIsBlank_ShouldHaveNone(string json)
    {
        var reading = Read(json);

        reading.Errors.ShouldBeEmpty();
        reading.Timer.ShouldNotBeNull().Label.ShouldBeNull();
    }

    [Test]
    public void Read_WhenTheLabelIsTwentyFourCharacters_ShouldAccept()
    {
        Read("""{ "minutes": 5, "label": "abcdefghijklmnopqrstuvwx" }""").Timer.ShouldNotBeNull().Label.ShouldBe("abcdefghijklmnopqrstuvwx");
    }

    [Test]
    public void Read_WhenTheLabelHasCombiningMarks_ShouldCountThemAsTextSlotsDo()
    {
        var label = string.Concat(Enumerable.Repeat("e\u0301", 24));

        Read($$"""{ "minutes": 5, "label": "{{label}}" }""").Timer.ShouldNotBeNull().Label.ShouldBe(label);
        Errors($$"""{ "minutes": 5, "label": "{{label}}e" }""").ShouldHaveSingleItem().ShouldBe(LABEL);
    }

    [Test]
    public void Read_WhenWarnEqualsTheLength_ShouldAccept()
    {
        Read("""{ "seconds": 30, "warn": 30 }""").Timer.ShouldNotBeNull().Warn.ShouldBe(30);
    }

    [TestCase("""{ "label": "\ud83d", "minutes": 5 }""")]
    [TestCase("""{ "\ud83d": 1, "minutes": 5 }""")]
    public void Read_WhenTextIsNotValidUtf16_ShouldRefuseWithoutThrowing(string json)
    {
        Errors(json).ShouldHaveSingleItem().ShouldBe("timer: text is not valid UTF-16");
    }

    [Test]
    public void Read_WhenTwoFieldsAreWrong_ShouldReportBoth()
    {
        Errors("""{ "minutes": 5, "start": "now", "chime": "yes" }""").ShouldBe([START, CHIME]);
    }

    [Test]
    public void Read_WhenGivenItsOwnPath_ShouldPutItInFront()
    {
        using var document = JsonDocument.Parse("""{ "minutes": 5, "chime": 1 }""");

        SlideTimerRules.Read(document.RootElement, "slides[2].timer").Errors
            .ShouldHaveSingleItem().ShouldBe("slides[2].timer.chime: must be true or false");
    }

    [Test]
    public void Read_WhenNullOrUndefinedOrLeftOut_ShouldHaveNoTimerAndNoErrors()
    {
        using var document = JsonDocument.Parse("null");
        JsonElement?[] given = [null, default(JsonElement), document.RootElement];

        foreach (var value in given)
        {
            var reading = SlideTimerRules.Read(value);

            reading.Timer.ShouldBeNull();
            reading.Errors.ShouldBeEmpty();
        }
    }

    [Test]
    public void Missing_WhenATimerSlideHasNone_ShouldSayItNeedsOne()
    {
        SlideTimerRules.Missing("timer", null).ShouldBe("timer: a timer slide needs one, for example {\"minutes\": 5}");
    }

    [Test]
    public void Missing_WhenATimerSlideHasOne_ShouldBeNull()
    {
        SlideTimerRules.Missing("timer", Timer()).ShouldBeNull();
    }

    [Test]
    public void Missing_WhenTheSlideIsAnotherLayout_ShouldBeNull()
    {
        SlideTimerRules.Missing("bullets", null).ShouldBeNull();
    }

    [Test]
    public void Validate_WhenTimerLayoutHasNoTimer_ShouldAccept()
    {
        using var slots = JsonDocument.Parse("""{ "headline": "Lab 1" }""");

        SlideValidator.Validate(TimerDefinition(), slots.RootElement, FitWidths.Default).Errors.ShouldBeEmpty();
    }

    [TestCase("bullets")]
    [TestCase("two-column")]
    [TestCase("practice")]
    [TestCase("compare")]
    [TestCase("big-number")]
    [TestCase("image")]
    [TestCase("video")]
    [TestCase("table")]
    [TestCase("chart")]
    [TestCase("gantt")]
    [TestCase("numbered-cards")]
    [TestCase("rules")]
    [TestCase("cards")]
    [TestCase("links")]
    [TestCase("stack")]
    [TestCase("bars")]
    [TestCase("flow")]
    [TestCase("levels")]
    [TestCase("columns-list")]
    [TestCase("timeline")]
    [TestCase("loop")]
    [TestCase("code")]
    public void Check_WhenTheLayoutHasAHeadlineAtTheTop_ShouldAccept(string layout)
    {
        Check(LayoutCatalogue.Find(layout).ShouldNotBeNull(), "{}", Timer()).ShouldBeEmpty();
    }

    [TestCase("""{ "position": "below" }""")]
    [TestCase("""{ "position": null }""")]
    [TestCase("""{ "position": 3 }""")]
    public void Check_WhenAnImageIsNotOnTheRight_ShouldAccept(string slots)
    {
        Check(ImageLayout.Definition, slots, Timer()).ShouldBeEmpty();
    }

    [Test]
    public void Check_WhenAnImageIsOnTheRight_ShouldRefuse()
    {
        Check(ImageLayout.Definition, """{ "position": "right" }""", Timer()).ShouldHaveSingleItem()
            .ShouldBe("timer: an image slide with position \"right\" has no room for one; use position \"below\" or another layout");
    }

    [TestCase("poll")]
    [TestCase("scales")]
    [TestCase("ranking")]
    [TestCase("points")]
    [TestCase("grid")]
    [TestCase("guess")]
    [TestCase("pin")]
    public void Check_WhenAPollOrQuestion_ShouldPointAtItsOwnLimit(string layout)
    {
        Check(LayoutCatalogue.Find(layout).ShouldNotBeNull(), "{}", Timer()).ShouldHaveSingleItem()
            .ShouldBe($"timer: a {layout} slide has its own time limit; set poll.limit when you add it, or limit with update_poll");
    }

    [TestCase("word-cloud", "timer: a word-cloud slide has its own time limit; set its limit slot")]
    [TestCase("open-text", "timer: an open-text slide has its own time limit; set its limit slot")]
    [TestCase("quiz", "timer: a quiz slide has its own time limit; set quiz.limit")]
    [TestCase("quote", "timer: a quote slide can't hold one; use a layout with a headline at the top, or the timer layout")]
    [TestCase("close", "timer: a close slide can't hold one; use a layout with a headline at the top, or the timer layout")]
    [TestCase("statement", "timer: a statement slide can't hold one; use a layout with a headline at the top, or the timer layout")]
    [TestCase("qa", "timer: a qa slide can't hold one; use a layout with a headline at the top, or the timer layout")]
    public void Check_WhenTheLayoutCannotHoldOne_ShouldRefuseWithItsText(string layout, string expected)
    {
        Check(LayoutCatalogue.Find(layout).ShouldNotBeNull(), "{}", Timer()).ShouldHaveSingleItem().ShouldBe(expected);
    }

    [TestCase("my-layout")]
    [TestCase("bullets")]
    [TestCase("poll")]
    public void Check_WhenTheLayoutIsATemplatesOwn_ShouldRefuseWhateverItIsCalled(string name)
    {
        var custom = new LayoutDefinition(name, "A template's own layout.", LayoutSurface.Light, []);

        Check(custom, "{}", Timer()).ShouldHaveSingleItem()
            .ShouldBe($"timer: a {name} slide can't hold one; use a layout with a headline at the top, or the timer layout");
    }

    [Test]
    public void Check_WhenTheSlideHasNoTimer_ShouldAcceptAnyLayout()
    {
        Check(LayoutCatalogue.Find("quote").ShouldNotBeNull(), "{}", null).ShouldBeEmpty();
    }

    [Test]
    public void Check_WhenATimerSlideHasALabel_ShouldRefuseIt()
    {
        Check(TimerDefinition(), "{}", Timer("Lab 1")).ShouldHaveSingleItem()
            .ShouldBe("timer.label: a timer slide's headline is its label; leave label out");
    }

    [Test]
    public void Check_WhenATimerSlideHasNoLabel_ShouldAccept()
    {
        Check(TimerDefinition(), "{}", Timer()).ShouldBeEmpty();
    }

    // A new built-in with a headline has to be put in LAYOUTS, or listed here with the reason it can't hold a timer.
    [Test]
    public void LAYOUTS_WhenABuiltInRequiresAHeadline_ShouldHoldItOrExceptIt()
    {
        string[] exceptions = ["close", "wheel"];
        var headed = LayoutCatalogue.Layouts
            .Where(layout => layout.Slots.Fields.Any(field => field.Name == "headline" && field.Required))
            .Select(layout => layout.Name);

        headed.Except(SlideTimerRules.LAYOUTS).Except(exceptions).ShouldBeEmpty();
    }

    private static SlideTimer Timer(string? label = null) => new(300, label, SlideTimerStart.OnArrival, null, false);

    // The timer layout as a test builds it: the catalogue's own comes separately.
    private static LayoutDefinition TimerDefinition() =>
        new("timer", "A countdown.", LayoutSurface.Dark, [new SlotField("headline", new TextSlot(24), true)]);

    private static SlideTimerReading Read(string json)
    {
        using var document = JsonDocument.Parse(json);
        return SlideTimerRules.Read(document.RootElement);
    }

    private static IReadOnlyList<string> Errors(string json) => Read(json).Errors;

    private static IReadOnlyList<string> Check(LayoutDefinition definition, string slots, SlideTimer? timer)
    {
        using var document = JsonDocument.Parse(slots);
        var validation = new SlotValidation();
        SlideTimerRules.Check(definition, document.RootElement, timer, validation);
        return validation.Errors;
    }
}
