using SlideWorks.Core.People;

namespace SlideWorks.UnitTest;

[TestFixture]
public class DisplayNameTests
{
    [TestCase("jordan.lee", "Jordan Lee")]
    [TestCase("jordan", "Jordan")]
    [TestCase("  mary.jane.watson ", "Mary Jane Watson")]
    [TestCase("jo..ann.", "Jo Ann")]
    [TestCase("o'neil.mcKay", "O'neil McKay")]
    [TestCase("jordan.lee2", "Jordan Lee2")]
    [TestCase("jordan_lee-smith+test", "Jordan_lee-smith+test")]
    [TestCase("JORDAN.LEE", "JORDAN LEE")]
    public void FromHandle_WhenAHandle_ShouldSpaceAndCapitaliseTheWords(string handle, string expected)
    {
        DisplayName.FromHandle(handle).ShouldBe(expected);
    }

    [TestCase("jordan lee", "jordan lee")]
    [TestCase(" Anna van der Berg ", "Anna van der Berg")]
    [TestCase("J. R. Smith", "J. R. Smith")]
    [TestCase("...", "...")]
    public void FromHandle_WhenAWrittenNameOrNoWords_ShouldOnlyTrim(string value, string expected)
    {
        DisplayName.FromHandle(value).ShouldBe(expected);
    }

    [TestCase("Ada Lovelace", "Ada Lovelace")]
    [TestCase("jordan.lee", "Jordan Lee")]
    [TestCase("Zo\u00eb \u00c5ngstr\u00f6m-Ng", "Zo\u00eb \u00c5ngstr\u00f6m-Ng")]
    [TestCase("Dev \U0001F469\u200D\U0001F4BB", "Dev \U0001F469\u200D\U0001F4BB")]
    public void UsableName_WhenANameOrHandle_ShouldAnswerItTidied(string value, string expected)
    {
        DisplayName.UsableName(value).ShouldBe(expected);
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("   ")]
    [TestCase("a\u0007b")]
    [TestCase("a\nb")]
    [TestCase("\u202Eevil")]
    [TestCase("a\u2066b")]
    [TestCase("Jordan\u200BLee")]
    [TestCase("Jordan\uFEFFLee")]
    [TestCase("jordan.lee@example.com")]
    public void UsableName_WhenNotAName_ShouldBeNull(string? value)
    {
        DisplayName.UsableName(value).ShouldBeNull();
    }

    [Test]
    public void UsableName_WhenOverTheLimit_ShouldBeNull()
    {
        DisplayName.UsableName(new string('a', DisplayName.MAX_LENGTH)).ShouldNotBeNull();
        DisplayName.UsableName(new string('a', DisplayName.MAX_LENGTH + 1)).ShouldBeNull();
    }

    [TestCase("jordan.lee@example.com", "Jordan Lee")]
    [TestCase("jordan\u200B.lee@example.com", "Jordan Lee")]
    [TestCase("...@example.com", "...")]
    public void NameFromEmail_WhenGivenAnEmail_ShouldTidyThePrefix(string email, string expected)
    {
        DisplayName.NameFromEmail(email).ShouldBe(expected);
    }

    [Test]
    public void NameFromEmail_WhenThePrefixIsTooLong_ShouldCutIt()
    {
        DisplayName.NameFromEmail(new string('y', 150) + "@example.com").ShouldBe("Y" + new string('y', 99));
    }

    [Test]
    public void NameFromEmail_WhenNothingUsableIsLeft_ShouldAnswerAStandIn()
    {
        DisplayName.NameFromEmail("\u200B@example.com").ShouldBe("User");
    }
}
