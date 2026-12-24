using SlideWorks.WebApi.Features.Sharing.Email;

namespace SlideWorks.WebApi.Tests.Sharing.Email;

[TestFixture]
public class ShareEmailTemplateTests
{
    [Test]
    public void Build_WhenValuesAreHostile_ShouldEncodeEveryValueInHtml()
    {
        var mail = ShareEmailTemplate.Build("to@x.example", "A&B", "a\"b@x.example", "<b>t</b>", "https://h.example/d/1/s?x=\"1\"", "https://h.example/u#t=a&b");

        mail.Html.ShouldNotContain("<b>");
        mail.Html.ShouldContain("A&amp;B");
        mail.Html.ShouldContain("&lt;b&gt;t&lt;/b&gt;");
        mail.Html.ShouldNotContain("x=\"1\"");
        mail.Html.ShouldNotContain("view");
        mail.UnsubscribeUrl.ShouldBe("https://h.example/u#t=a&b");
    }

    [Test]
    public void Clean_WhenCutInsideSurrogatePair_ShouldKeepNoHalfPair()
    {
        var cleaned = ShareEmailTemplate.Clean(new string('a', 59) + char.ConvertFromUtf32(0x1F600), 60, "x");

        cleaned.ShouldBe(new string('a', 59));
    }

    [Test]
    public void Clean_WhenNothingLeft_ShouldUseTheFallback()
    {
        ShareEmailTemplate.Clean(char.ConvertFromUtf32(0x202E) + "\r\n", 60, "Someone").ShouldBe("Someone");
    }

    [Test]
    public void Build_WhenNameOverSixty_ShouldCutItToSixty()
    {
        var mail = ShareEmailTemplate.Build("a@b.example", new string('N', 90), "s@b.example", "Deck", "https://h.example/d/1", "https://h.example/u");

        mail.Subject.ShouldBe($"{new string('N', 60)} shared a deck with you");
        mail.Html.ShouldNotContain(new string('N', 61));
    }

    [Test]
    public void Clean_WhenValueHasNul_ShouldDropIt()
    {
        ShareEmailTemplate.Clean("a" + char.ConvertFromUtf32(0) + "b", 60, "x").ShouldBe("ab");
    }

    [Test]
    public void Build_WhenADeckIsShared_ShouldBeWordForWordTheSame()
    {
        var mail = ShareEmailTemplate.Build("to@x.example", "Sam Rivera", "sam@team.example", "Q3 roadmap", "https://h.example/d/1", "https://h.example/u");

        mail.Subject.ShouldBe("Sam Rivera shared a deck with you");
        mail.Text.ShouldBe("Sam Rivera (sam@team.example) shared a deck with you.\n\nQ3 roadmap\nhttps://h.example/d/1\n\nDon't want these emails? Unsubscribe: https://h.example/u\n");
        mail.Html.ShouldBe("<p>Sam Rivera (sam@team.example) shared a deck with you.</p><p><a href=\"https://h.example/d/1\">Q3 roadmap</a></p><p>Don't want these emails? <a href=\"https://h.example/u\">Unsubscribe</a></p>");
    }

    [Test]
    public void Build_WhenAPageHasNoTitleLeft_ShouldCallItAnUntitledPage()
    {
        var mail = ShareEmailTemplate.Build("to@x.example", "Sam Rivera", "sam@team.example", " ", "https://h.example/p", "https://h.example/u", ShareKind.Page);

        mail.Text.ShouldContain("\n\nUntitled page\n");
    }
}
