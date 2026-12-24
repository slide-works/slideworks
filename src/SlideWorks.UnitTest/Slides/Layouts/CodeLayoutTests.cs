using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Slides.Layouts;

namespace SlideWorks.UnitTest.Slides.Layouts;

[TestFixture]
public class CodeLayoutTests
{
    private const string CALLOUT_REFUSAL = "too long to fit under the code. Shorten the callout";
    private const string FIT_REFUSAL = "too much code to read from the back of a room: ";

    [Test]
    public void Definition_WhenRead_ShouldBeLastEitherSurfaceWithTheTrackerAndFocusSteps()
    {
        LayoutCatalogue.Layouts[^1].ShouldBeSameAs(CodeLayout.Definition);
        CodeLayout.Definition.Name.ShouldBe("code");
        CodeLayout.Definition.Surface.ShouldBe(LayoutSurface.Either);
        CodeLayout.Definition.Tracker.ShouldBeTrue();
        CodeLayout.Definition.StepsFrom.ShouldBe("focus");
    }

    [Test]
    public void Validate_WhenOneLineOfCode_ShouldAccept()
    {
        Validate(Slide("var x = 1;")).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenTwelveLinesOf40_ShouldAccept()
    {
        Validate(Slide(Lines(12, 40))).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenAThirteenthLine_ShouldRefuseAtTheCode()
    {
        Validate(Slide(Lines(13, 10))).Errors.ShouldBe(["code.code.text: at most 12 lines (got 13)"]);
    }

    [Test]
    public void Validate_WhenLeadingSpacesAndABlankLine_ShouldAccept()
    {
        Validate(Slide("if (a)\n{\n\n        b();\n}")).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenATab_ShouldRefuseWithUseSpaces()
    {
        Validate(Slide("if (a)\n\tb();")).Errors.ShouldBe(["code.code.text: use spaces, not tabs"]);
    }

    [Test]
    public void Validate_WhenACarriageReturn_ShouldRefuseAsTextDoes()
    {
        Validate(Slide("a\r\nb")).Errors.ShouldBe(["code.code.text: use \\n for a line break"]);
    }

    [Test]
    public void Validate_WhenANulCharacter_ShouldRefuseAsControl()
    {
        Validate(Slide("a\u0000b")).Errors.ShouldBe(["code.code.text: control characters are not allowed"]);
    }

    [Test]
    public void Validate_WhenOnlySpaces_ShouldRefuseAsEmpty()
    {
        Validate(Slide("   ")).Errors.ShouldBe(["code.code.text: must not be empty"]);
    }

    [Test]
    public void Validate_WhenALineOf110Columns_ShouldAccept()
    {
        Validate(Slide(new string('x', 110))).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenALineOf111Columns_ShouldRefuseWithTheFitSentence()
    {
        Validate(Slide(new string('x', 111))).Errors.ShouldBe(
            [$"code.code.text: {FIT_REFUSAL}1 lines, longest 111 characters. Cut it to the lines that make the point"]);
    }

    [Test]
    public void Validate_WhenAWideLineOf55Characters_ShouldAcceptAndOf56ShouldRefuse()
    {
        Validate(Slide(new string('日', 55))).Errors.ShouldBeEmpty();
        Validate(Slide(new string('日', 56))).Errors.Single().ShouldContain("longest 112 characters");
    }

    [Test]
    public void Validate_WhenNineLinesWithACallout_ShouldAcceptAndTenShouldRefuse()
    {
        const string CALLOUT = """, "callout": { "tone": "accent", "text": "Mind this line" }""";

        Validate(Slide(Lines(9, 40), CALLOUT)).Errors.ShouldBeEmpty();
        Validate(Slide(Lines(10, 40), CALLOUT)).Errors.ShouldBe(
            [$"code.code.text: {FIT_REFUSAL}10 lines, longest 40 characters. Cut it to the lines that make the point"]);
    }

    [Test]
    public void Validate_WhenNineLinesAndTheLongestCalloutThatFits_ShouldAcceptAndOneMoreCharacterShouldRefuse()
    {
        // At 24 px the window of nine lines is 457.6 px; two lines of callout come to 161.6 and fit in 620, three do not.
        Validate(Slide(Lines(9, 110), Callout(199))).Errors.ShouldBeEmpty();
        Validate(Slide(Lines(9, 110), Callout(200))).Errors.ShouldBe(["code.callout.text: " + CALLOUT_REFUSAL]);
    }

    [Test]
    public void Validate_WhenSevenLinesAndATwoLineCallout_ShouldAcceptWithinOnePixelOfTheBody()
    {
        // Seven lines of 85 columns are drawn at 31 px: 112 + 7 * 1.6 * 31 = 459.2, plus 161.6 is 620.8, 0.8 px over.
        Validate(Slide(Lines(7, 85), Callout(199))).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenAThreeLineCalloutUnderNineLines_ShouldRefuseIt()
    {
        Validate(Slide(Lines(9, 40), Callout(220))).Errors.ShouldBe(["code.callout.text: " + CALLOUT_REFUSAL]);
    }

    [Test]
    public void Validate_WhenALongCalloutUnderShortCode_ShouldAccept()
    {
        Validate(Slide(Lines(5, 40), Callout(220))).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenACalloutDoesNotFitUnderTheTallerOfTwoPanels_ShouldRefuseIt()
    {
        Validate(Slide(Lines(5, 40), Callout(220), after: Lines(9, 40))).Errors.ShouldBe(["code.callout.text: " + CALLOUT_REFUSAL]);
        Validate(Slide(Lines(9, 40), Callout(220), after: Lines(5, 40))).Errors.ShouldBe(["code.callout.text: " + CALLOUT_REFUSAL]);
    }

    [Test]
    public void Validate_WhenTheCodeIsRefusedAndHasACallout_ShouldOnlyRefuseTheCode()
    {
        Validate(Slide(Lines(10, 40), Callout(220))).Errors.ShouldBe(
            [$"code.code.text: {FIT_REFUSAL}10 lines, longest 40 characters. Cut it to the lines that make the point"]);
    }

    [Test]
    public void Validate_WhenBeforeAndAfterAt50Columns_ShouldAcceptAndAt51ShouldRefuseTheWiderSide()
    {
        Validate(Slide(Lines(12, 50), after: Lines(12, 50))).Errors.ShouldBeEmpty();
        Validate(Slide(Lines(12, 50), after: Lines(12, 51))).Errors.ShouldBe(
            [$"code.after.text: {FIT_REFUSAL}12 lines, longest 51 characters. Cut it to the lines that make the point"]);
    }

    [Test]
    public void Validate_WhenTheCodeIsPastTheLineAtTheSharedWidth_ShouldNameItsOwnPanel()
    {
        // Alone, 60 columns read at 26 px; beside another panel (816 px each) they do not.
        Validate(Slide(Lines(4, 60))).Errors.ShouldBeEmpty();
        Validate(Slide(Lines(4, 60), after: Lines(4, 20))).Errors.Single().ShouldStartWith("code.code.text: " + FIT_REFUSAL);
    }

    [Test]
    public void Validate_WhenFocusHasLinesOfTheCode_ShouldAccept()
    {
        Validate(Slide(Lines(8, 20), focus: """[{ "from": 2, "to": 4 }, { "from": 8, "to": 8 }]""")).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenFocusLineIsPastTheEnd_ShouldRefuse()
    {
        Validate(Slide(Lines(8, 20), focus: """[{ "from": 9, "to": 9 }]""")).Errors.ShouldBe(
            ["code.focus[0].from: at most 8 (the number of lines)", "code.focus[0].to: at most 8 (the number of lines)"]);
    }

    [Test]
    public void Validate_WhenFocusToIsBelowFrom_ShouldRefuse()
    {
        Validate(Slide(Lines(8, 20), focus: """[{ "from": 5, "to": 3 }]""")).Errors.ShouldBe(["code.focus[0].to: at least 5"]);
    }

    [Test]
    public void Validate_WhenFocusWithAfter_ShouldRefuse()
    {
        Validate(Slide(Lines(8, 20), after: Lines(8, 20), focus: """[{ "from": 1, "to": 2 }]""")).Errors.ShouldBe(
            ["code.focus: not allowed with after"]);
    }

    [Test]
    public void Validate_WhenSixFocusRanges_ShouldRefuse()
    {
        var six = string.Join(',', Enumerable.Repeat("""{ "from": 1, "to": 1 }""", 6));

        Validate(Slide(Lines(8, 20), focus: $"[{six}]")).Errors.ShouldBe(["code.focus: at most 5 items"]);
    }

    [Test]
    public void Validate_WhenAddedNamesALineThatDoesNotExist_ShouldRefuse()
    {
        Validate(Slide(Lines(3, 20), added: "[4]")).Errors.ShouldBe(["code.code.added[0]: at most 3 (the number of lines)"]);
    }

    [Test]
    public void Validate_WhenFocusIsAWholeNumberWrittenAs3Point0_ShouldAccept()
    {
        Validate(Slide(Lines(8, 20), focus: """[{ "from": 3.0, "to": 1e1 }]""")).Errors.ShouldBe(["code.focus[0].to: at most 8 (the number of lines)"]);
        Validate(Slide(Lines(8, 20), focus: """[{ "from": 3.0, "to": 4.0 }]""")).Errors.ShouldBeEmpty();
    }

    [Test]
    public void Validate_WhenAddedAndRemovedAreWholeNumbersWrittenAs3Point0_ShouldAcceptAndCheckThem()
    {
        Validate(Slide(Lines(3, 20), added: "[3.0]")).Errors.ShouldBeEmpty();
        Validate(Slide(Lines(3, 20), added: "[4.0]")).Errors.ShouldBe(["code.code.added[0]: at most 3 (the number of lines)"]);
        Validate(Slide(Lines(3, 20), removed: "[3.0]")).Errors.ShouldBeEmpty();
        Validate(Slide(Lines(3, 20), removed: "[1e1]")).Errors.ShouldBe(["code.code.removed[0]: at most 3 (the number of lines)"]);
    }

    [Test]
    public void Validate_WhenRemovedNamesALineThatDoesNotExist_ShouldRefuse()
    {
        Validate(Slide(Lines(3, 20), removed: "[4]")).Errors.ShouldBe(["code.code.removed[0]: at most 3 (the number of lines)"]);
    }

    [Test]
    public void Validate_WhenTheLanguageIsUnknown_ShouldRefuse()
    {
        var slots = JsonNode.Parse(Slide("x"))!;
        slots["code"]!["language"] = "cobol";

        Validate(slots.ToJsonString()).Errors.Single().ShouldStartWith("code.code.language: expected one of");
    }

    [Test]
    public void Validate_WhenTheFileNameHasALineBreakOrIsTooLong_ShouldRefuse()
    {
        var slots = JsonNode.Parse(Slide("x"))!;
        slots["code"]!["file"] = "a\nb";
        Validate(slots.ToJsonString()).Errors.ShouldBe(["code.code.file: line breaks are not allowed here"]);

        slots["code"]!["file"] = new string('f', 61);
        Validate(slots.ToJsonString()).Errors.Single().ShouldStartWith("code.code.file: at most 60 characters");
    }

    [Test]
    public void Validate_WhenTheLabelIsTooLong_ShouldNameTheField()
    {
        var slots = JsonNode.Parse(Slide("x"))!;
        slots["code"]!["label"] = new string('l', 25);

        Validate(slots.ToJsonString()).Errors.Single().ShouldStartWith("code.code.label: at most 24 characters");
    }

    [Test]
    public void Steps_WhenOneByOneWithTwoFocusRangesAndACalloutLast_ShouldCountThree()
    {
        var slots = Slide(Lines(8, 20), focus: """[{ "from": 1, "to": 2 }, { "from": 4, "to": 4 }]""",
            tail: """, "reveal": "one-by-one", "callout": { "tone": "accent", "text": "Look here", "reveal": "last" }""");
        using var document = JsonDocument.Parse(slots);

        CodeLayout.Definition.Steps!.Count(document.RootElement).ShouldBe(3);
    }

    [Test]
    public void Steps_WhenRevealIsAllAndTheCalloutRevealsLast_ShouldCountOne()
    {
        var slots = Slide(Lines(8, 20), focus: """[{ "from": 1, "to": 2 }, { "from": 4, "to": 4 }]""",
            tail: """, "reveal": "all", "callout": { "tone": "accent", "text": "Look here", "reveal": "last" }""");
        using var document = JsonDocument.Parse(slots);

        CodeLayout.Definition.Steps!.Count(document.RootElement).ShouldBe(1);
    }

    [Test]
    public void Steps_WhenRevealIsAll_ShouldHaveNoStepsOfItsOwn()
    {
        using var document = JsonDocument.Parse(Slide(Lines(8, 20), focus: """[{ "from": 1, "to": 2 }]"""));

        CodeLayout.Definition.Steps!.Count(document.RootElement).ShouldBe(0);
    }

    [Test]
    public void ToJsonSchema_WhenCodeSlot_ShouldSayNoTabsAndTheLineLimitInDescription()
    {
        var text = CodeLayout.Definition.ToJsonSchema()["properties"]!["code"]!["properties"]!["text"]!;

        text["description"]!.GetValue<string>().ShouldContain("No tabs");
        text["description"]!.GetValue<string>().ShouldContain("at most 12 lines");
        text["description"]!.GetValue<string>().ShouldContain("a trailing newline counts as a line");
        text["type"]!.GetValue<string>().ShouldBe("string");
    }

    [Test]
    public void Of_WhenCodeLayoutCapacityIsMeasured_ShouldNotThrowAndMeasureFocus()
    {
        var capacity = LayoutCapacity.Of(CodeLayout.Definition);

        capacity.Single().Slot.ShouldBe("focus");
        capacity.Single().Fits.ShouldBe(5);
    }

    [Test]
    public void Languages_WhenListed_ShouldBeTheContractsEighteen()
    {
        CodeLayout.Languages.ShouldBe(
        [
            "csharp", "typescript", "javascript", "tsx", "json", "yaml", "sql", "bash", "python", "go", "java", "kotlin",
            "scala", "swift", "rust", "html", "css", "text",
        ]);
    }

    // The first characters of a callout that is no longer than the contract allows (220).
    private static string Callout(int length)
    {
        const string TEXT = "Sam Rivera's team at Northwind Harbour reads this total every morning before the first order ships out to customers and checks it against the ledger twice before it signs off on the morning run and sends the confirmation";
        return $$"""
            , "callout": { "tone": "accent", "text": "{{TEXT[..length]}}" }
            """;
    }

    private static string Lines(int count, int columns) =>
        string.Join('\n', Enumerable.Range(1, count).Select(n => ("    line " + n + " ").PadRight(columns, 'x')[..columns]));

    // The slots of a code slide as JSON. after, focus and added are JSON or the code of the after panel.
    private static string Slide(string code, string tail = "", string? after = null, string? focus = null, string? added = null, string? removed = null)
    {
        var panel = new JsonObject { ["text"] = code, ["language"] = "csharp" };
        if (added is not null)
        {
            panel["added"] = JsonNode.Parse(added);
        }

        if (removed is not null)
        {
            panel["removed"] = JsonNode.Parse(removed);
        }

        var slots = new JsonObject { ["headline"] = "One pass instead of a loop", ["code"] = panel };
        if (after is not null)
        {
            slots["after"] = new JsonObject { ["text"] = after, ["language"] = "csharp" };
        }

        if (focus is not null)
        {
            slots["focus"] = JsonNode.Parse(focus);
        }

        var json = slots.ToJsonString();
        return tail.Length == 0 ? json : json[..^1] + tail + "}";
    }

    private static SlideValidationResult Validate(string slots)
    {
        using var document = JsonDocument.Parse(slots);
        return SlideValidator.Validate("code", document.RootElement);
    }
}
