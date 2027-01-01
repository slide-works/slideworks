using System.Text.Json;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Slides.Layouts;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class WheelLayoutTests
{
    private const string HEADLINE = "Who shares their check first?";

    // 40 Thai characters, counting the vowels and tone marks.
    private const string THAI_ENTRY = "ทีมงานของเราเขียนกฎร่วมกันทุกสัปดาห์นะคะ";

    [TestCase(2)]
    [TestCase(50)]
    public void Wheel_WhenItHoldsTwoToFifty_ShouldBeAccepted(int count)
    {
        Validate(HEADLINE, Names(count)).Errors.ShouldBeEmpty();
    }

    [TestCase(1, "wheel.entries: at least 2 items")]
    [TestCase(51, "wheel.entries: at most 50 items")]
    public void Wheel_WhenItHoldsTooFewOrTooMany_ShouldBeRefused(int count, string expected)
    {
        Validate(HEADLINE, Names(count)).Errors.ShouldHaveSingleItem().ShouldBe(expected);
    }

    [Test]
    public void Wheel_WhenAnEntryRepeats_ShouldBeAccepted()
    {
        Validate(HEADLINE, ["Sam Rivera", "Sam Rivera"]).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Wheel_WhenAnEntryHas41Characters_ShouldBeRefused()
    {
        Validate(HEADLINE, [new string('a', 41), "Alex Chen"]).Errors
            .ShouldHaveSingleItem().ShouldStartWith("wheel.entries[0]: at most 40 characters", Case.Sensitive);
    }

    [Test]
    public void Wheel_WhenAnEntryHas40ThaiCharacters_ShouldBeAccepted()
    {
        THAI_ENTRY.Length.ShouldBe(40);
        Validate(HEADLINE, [THAI_ENTRY, "Alex Chen"]).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Wheel_WhenTheHeadlineTakesThreeLinesBesideTheWheel_ShouldBeRefused()
    {
        var headline = new string('W', 39);

        Validate(headline, Names(2)).Errors.ShouldHaveSingleItem()
            .ShouldBe("wheel.headline: headline: too much text to fit in 2 lines beside the wheel (it wraps to about 3 even at the smallest size); shorten it");
    }

    [Test]
    public void Wheel_WhenTheHeadlineTakesTwoLinesBesideTheWheel_ShouldBeAccepted()
    {
        Validate(new string('W', 26), Names(2)).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Wheel_WhenItHasATimer_ShouldRefuseTheTimer()
    {
        using var slots = Slots(HEADLINE, Names(2));
        var validation = new SlotValidation();

        SlideTimerRules.Check(WheelLayout.Definition, slots.RootElement, new SlideTimer(300, null, SlideTimerStart.OnArrival, null, false), validation);

        validation.Errors.ShouldBe(["timer: a wheel slide can't hold one; use a layout with a headline at the top, or the timer layout"]);
    }

    [Test]
    public void Capacity_WhenAListTakesFifty_ShouldReportFifty()
    {
        var capacity = LayoutCapacity.Of(WheelLayout.Definition).ShouldHaveSingleItem();

        capacity.Slot.ShouldBe("entries");
        capacity.Fits.ShouldBe(50);
    }

    // Every item of a measured list gets an ending of its own. A list that refuses a repeat shows that the fiftieth
    // still differs from the others and is still a character an agent could send.
    [Test]
    public void Capacity_WhenAListRefusesRepeats_ShouldGiveFiftyItemsEndingsOfTheirOwn()
    {
        var endings = new List<char>();
        var layout = new LayoutDefinition("distinct", "A test's own.", LayoutSurface.Light,
            [new SlotField("entries", new ListSlot(new TextSlot(40), 2, 50), true)],
            rules: (slots, path, validation) =>
            {
                var items = slots.GetProperty("entries").EnumerateArray().Select(item => item.GetString()!).ToList();
                endings = items.Select(item => item[^1]).ToList();
                if (items.Distinct(StringComparer.Ordinal).Count() != items.Count)
                {
                    validation.Fail($"{path}.entries", "an entry repeats");
                }
            });

        LayoutCapacity.Of(layout, nameof(Capacity_WhenAListRefusesRepeats_ShouldGiveFiftyItemsEndingsOfTheirOwn)).ShouldHaveSingleItem().Fits.ShouldBe(50);
        endings.Count.ShouldBe(50);
        endings.ShouldAllBe(ending => char.IsAsciiLetter(ending));
    }

    // The first 26 endings are the small letters they always were, so a list no longer than that reports what it did.
    [Test]
    public void Capacity_WhenALayoutIsNotTheWheel_ShouldHaveNoListPast26()
    {
        var lists = LayoutCatalogue.Layouts
            .Where(layout => layout.Name != "wheel")
            .SelectMany(layout => layout.Slots.Fields.Select(field => (layout.Name, List: field.Type as ListSlot)))
            .Where(slot => slot.List is not null)
            .ToList();

        lists.ShouldNotBeEmpty();
        lists.Where(slot => slot.List!.MaxItems > 26).ShouldBeEmpty();
    }

    private static string[] Names(int count) => Enumerable.Range(1, count).Select(i => $"Name {i}").ToArray();

    private static JsonDocument Slots(string headline, string[] entries) =>
        JsonDocument.Parse(JsonSerializer.Serialize(new { headline, entries }));

    private static SlideValidationResult Validate(string headline, string[] entries)
    {
        using var slots = Slots(headline, entries);
        return SlideValidator.Validate("wheel", slots.RootElement);
    }
}
