using SlideWorks.WebApi.Features.Playbooks;

namespace SlideWorks.WebApi.Tests.Playbooks;

[TestFixture]
public class PlaybookValidationTests
{
    private static readonly PlaybookInput[] NONE = [];

    [Test]
    public void Check_WhenEverythingFits_ShouldPass()
    {
        Should.NotThrow(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [new PlaybookInput("quarter_1", "The quarter", true, "")]));
    }

    [TestCase("")]
    [TestCase("   ")]
    public void Check_WhenNameBlank_ShouldRefuseNameInvalid(string name)
    {
        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check(name, "ab", "Purpose", "Prompt", NONE));

        error.Code.ShouldBe("name_invalid");
        error.Field.ShouldBe("name");
        error.Message.ShouldBe("Give the playbook a name of up to 80 characters.");
    }

    [Test]
    public void Check_WhenNameOver80_ShouldRefuseNameInvalid()
    {
        Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check(new string('n', 81), "ab", "Purpose", "Prompt", NONE)).Code.ShouldBe("name_invalid");
    }

    [TestCase("a")]
    [TestCase("-ab")]
    [TestCase("ab-")]
    [TestCase("Ab")]
    [TestCase("a b")]
    public void Check_WhenShortNameBad_ShouldRefuseShortNameInvalid(string shortName)
    {
        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", shortName, "Purpose", "Prompt", NONE));

        error.Code.ShouldBe("short_name_invalid");
        error.Message.ShouldBe("Short names use lowercase letters, digits and hyphens, 2 to 40 characters.");
    }

    [Test]
    public void Check_WhenShortNameOver40_ShouldRefuse()
    {
        Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", new string('a', 41), "Purpose", "Prompt", NONE)).Code.ShouldBe("short_name_invalid");
    }

    [Test]
    public void Check_WhenPurposeOver160_ShouldRefusePurposeInvalid()
    {
        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", new string('p', 161), "Prompt", NONE));

        error.Code.ShouldBe("purpose_invalid");
        error.Message.ShouldBe("Say what it is for in up to 160 characters.");
    }

    [Test]
    public void Check_WhenPromptEmpty_ShouldRefuseWithText()
    {
        Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", " ", NONE)).Message.ShouldBe("The prompt is empty.");
    }

    [Test]
    public void Check_WhenPromptOver50000_ShouldRefuseWithCount()
    {
        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", new string('x', 50_001), NONE));

        error.Code.ShouldBe("prompt_invalid");
        error.Field.ShouldBe("prompt");
        error.Message.ShouldBe("The prompt is 50,001 characters. The limit is 50,000.");
    }

    [Test]
    public void Check_WhenPromptExactly50000_ShouldPass()
    {
        Should.NotThrow(() => PlaybookValidation.Check("Name", "ab", "Purpose", new string('x', 50_000), NONE));
    }

    [Test]
    public void Check_When26Inputs_ShouldRefuse()
    {
        var inputs = Enumerable.Range(0, 26).Select(i => new PlaybookInput($"in{i}", "d", false, "")).ToList();

        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", inputs));

        error.Code.ShouldBe("inputs_invalid");
        error.Message.ShouldBe("A playbook can have up to 25 inputs.");
    }

    [Test]
    public void Check_When25Inputs_ShouldPass()
    {
        Should.NotThrow(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [.. Enumerable.Range(0, 25).Select(i => new PlaybookInput($"in{i}", "d", false, ""))]));
    }

    [TestCase("Quarter")]
    [TestCase("has-hyphen")]
    [TestCase("")]
    public void Check_WhenInputNameBad_ShouldRefuse(string name)
    {
        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [new PlaybookInput(name, "d", true, "")]));

        error.Message.ShouldBe("Input names use lowercase letters, digits and underscores, and each name is used once.");
    }

    [Test]
    public void Check_WhenInputNameRepeated_ShouldRefuse()
    {
        Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [new PlaybookInput("a", "d", true, ""), new PlaybookInput("a", "d", true, "")]))
            .Code.ShouldBe("inputs_invalid");
    }

    [Test]
    public void Check_WhenInputDescriptionOrExampleTooLong_ShouldRefuseWithName()
    {
        var error = Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [new PlaybookInput("team", "d", true, new string('e', 121))]));

        error.Message.ShouldBe("Input team: descriptions are up to 200 characters and examples up to 120.");
        Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [new PlaybookInput("team", new string('d', 201), true, "")])).Code.ShouldBe("inputs_invalid");
        Should.Throw<PlaybookRefusedException>(() => PlaybookValidation.Check("Name", "ab", "Purpose", "Prompt", [new PlaybookInput("team", "", true, "")])).Code.ShouldBe("inputs_invalid");
    }
}
