using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Tests.ServerPreviews;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Draw;

// The two general guides of image_guide. No server needed.
[TestFixture]
public class GuideTextTests
{
    [Test]
    public async Task Text_WhenOff_ShouldBeTodaysText()
    {
        var file = Path.Combine(Directory.GetParent(JsonShape.ScreensDirectory())!.FullName, "image-guide.md");

        GuideText.Off.ShouldBe(await File.ReadAllTextAsync(file));
    }

    [Test]
    public void Text_WhenOn_ShouldReplaceOnlyHowToDrawAndRefusals()
    {
        var off = Sections(GuideText.Off);
        var on = Sections(GuideText.On);

        on.Select(Heading).ShouldBe(off.Select(Heading));
        on.Zip(off).Where(pair => pair.First.TrimEnd() != pair.Second.TrimEnd()).Select(pair => Heading(pair.First))
            .ShouldBe(["4. How", "6. When it is refused"]);
        GuideText.On.ShouldContain("call `image_guide` again with `picture`", Case.Insensitive);
        GuideText.On.ShouldContain("kept for 24 hours until a slide uses it");
        BrowserWords.ShouldNotAppearIn(GuideText.On);
    }

    private static string[] Sections(string text) => text.ReplaceLineEndings("\n").Split("\n## ");

    private static string Heading(string section) => section.Split('\n')[0];
}
