using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.UnitTest.Polls;

// The content of each quick poll preset (SW-619 C1).
[TestFixture]
public class QuickPresetsTests
{
    private const string POLL_TEXTS = """{"question":"Ready?","options":""";

    [TestCase(QuickPreset.YesNo, "poll", POLL_TEXTS + """["Yes","No"]}""", PollResults.Live)]
    [TestCase(QuickPreset.YesNoNotSure, "poll", POLL_TEXTS + """["Yes","No","Not sure"]}""", PollResults.Live)]
    [TestCase(QuickPreset.Agree, "poll", POLL_TEXTS + """["Strongly agree","Agree","Neutral","Disagree","Strongly disagree"]}""", PollResults.Live)]
    [TestCase(QuickPreset.Rating, "scales", """{"question":"Ready?","statements":["Rating"],"min":1,"max":5}""", PollResults.Live)]
    [TestCase(QuickPreset.Abcd, "poll", POLL_TEXTS + """["A","B","C","D"]}""", PollResults.Live)]
    [TestCase(QuickPreset.Number, "guess", """{"question":"Ready?","lowest":0,"highest":100}""", PollResults.AfterClose)]
    public void Of_WhenPresetIsGiven_ShouldGiveItsLayoutTextsAndResults(QuickPreset preset, string layout, string slots, PollResults results)
    {
        var content = QuickPresets.Of(preset, "Ready?", null, null, null);

        content.ShouldBe(new QuickContent(layout, slots, false, results));
    }

    [Test]
    public void Of_WhenSomeAnswersAreTyped_ShouldKeepTheOtherLetters()
    {
        var content = QuickPresets.Of(QuickPreset.Abcd, "", ["Tea", "", "  ", "Coffee "], null, null);

        content.Typed.ShouldBeTrue();
        Options(content).ShouldBe(["Tea", "B", "C", "Coffee"]);
    }

    [TestCase(null)]
    [TestCase("   ")]
    public void Of_WhenQuestionIsBlank_ShouldStoreItEmpty(string? question)
    {
        var content = QuickPresets.Of(QuickPreset.YesNo, question, null, null, null);

        using var slots = JsonDocument.Parse(content.SlotsJson);
        slots.RootElement.GetProperty("question").GetString().ShouldBe("");
    }

    [Test]
    public void Of_WhenARangeIsGiven_ShouldUseIt()
    {
        var content = QuickPresets.Of(QuickPreset.Number, "", null, 10, 1_000_000_000);

        content.SlotsJson.ShouldBe("""{"question":"","lowest":10,"highest":1000000000}""");
    }

    private static List<string?> Options(QuickContent content)
    {
        using var slots = JsonDocument.Parse(content.SlotsJson);
        return slots.RootElement.GetProperty("options").EnumerateArray().Select(option => option.GetString()).ToList();
    }
}
