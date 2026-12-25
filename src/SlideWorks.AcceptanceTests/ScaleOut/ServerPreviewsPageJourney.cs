using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;
using static Microsoft.Playwright.Assertions;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// From a page's text to a preview the person can open (SW-1720), across two pods.
[TestFixture]
[CancelAfter(240_000)]
public class ServerPreviewsPageJourney : ServerPreviewsJourney
{
    // Criteria: an agent gets the steps from try_page on pod A, sends an image file to pod B, and has its slides drawn through
    // A. The person opens the link on pod B and sees the very pictures the agent was given. Someone else who opens it is told
    // it isn't there, and can't read its data or a picture.
    [Test]
    public async Task TryPage_WhenTwoPods_ShouldShowThePicturesOnTheOther()
    {
        await using var agent = await Pods.A.ConnectAgentAsync(TestUser.Sam);
        const string text = "# Release numbers\n\nShow what shipped, then the chart.";
        var uploadUrl = await StepsUploadUrlAsync(agent, text);
        new Uri(uploadUrl).GetLeftPart(UriPartial.Authority).ShouldBe(Pods.A.BaseUrl);

        using var anonymous = new HttpClient();
        using var content = new ByteArrayContent(await SolidPngAsync("#ff0000", 1600, 900));
        content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        using var put = await anonymous.PutAsync($"{On(Pods.B, uploadUrl)}/chart.png", content);
        put.StatusCode.ShouldBe(HttpStatusCode.NoContent, await put.Content.ReadAsStringAsync());

        var (drawn, pictures) = await CallForPicturesAsync(agent, "try_page", new()
        {
            ["text"] = text,
            ["title"] = "Release numbers",
            ["slides"] = new[]
            {
                Quote("Release 4.2 shipped 23 items."),
                new { layout = "image", slots = new { headline = "What shipped", image = new { image = "chart.png", alt = "A chart" } } },
            },
        });

        Numbers(drawn, "pictures").ShouldBe([1, 2]);
        drawn.GetProperty("refused").GetArrayLength().ShouldBe(0, drawn.GetRawText());
        drawn.GetProperty("not_drawn").GetArrayLength().ShouldBe(0, drawn.GetRawText());
        pictures.Count.ShouldBe(2);
        foreach (var picture in pictures)
        {
            AgentSeed.PngSize(picture).ShouldBe((1920, 1080));
        }
        // The uploaded image is red all over: it shows on the slide that names it, and only there.
        IsRed(await MiddleColourAsync(pictures[1])).ShouldBeTrue("slide 2 shows the image sent to pod B");
        IsRed(await MiddleColourAsync(pictures[0])).ShouldBeFalse("slide 1 names no image");
        var link = drawn.GetProperty("url").GetString().ShouldNotBeNull();
        var previewId = PreviewIdOf(uploadUrl);
        link.ShouldBe($"{Pods.A.BaseUrl}/previews/{previewId}");

        await using var sam = await OpenAsAsync(Pods.B, TestUser.Sam);
        var page = await sam.NewPageAsync();
        var preview = new PreviewPage(page);
        await page.GotoAsync(On(Pods.B, link));
        await Expect(preview.Slides).ToHaveCountAsync(2);
        await Expect(preview.OpenSlideButtons).ToHaveCountAsync(2);
        for (var i = 0; i < 2; i++)
        {
            var width = await preview.Slides.Nth(i).EvaluateAsync<int>(
                "slide => { const img = slide.querySelector('img'); return img.decode().then(() => img.naturalWidth); }");
            width.ShouldBe(1920, $"slide {i + 1}'s picture on the preview page");
        }

        using var owner = HttpAs(Pods.B, TestUser.Sam);
        var view = JsonSerializer.Deserialize<JsonElement>(await owner.GetStringAsync($"/api/previews/{previewId}"));
        var paths = view.GetProperty("slides").EnumerateArray().Select(slide => slide.GetProperty("picture").GetString()!).ToList();
        paths.Count.ShouldBe(2);
        for (var i = 0; i < 2; i++)
        {
            (await owner.GetByteArrayAsync(paths[i])).ShouldBe(pictures[i], $"slide {i + 1} on pod B is the one the agent got");
        }

        await using var alex = await OpenAsAsync(Pods.B, TestUser.Alex);
        var theirs = await alex.NewPageAsync();
        var notTheirs = new PreviewPage(theirs);
        await theirs.GotoAsync(On(Pods.B, link));
        await Expect(notTheirs.Gone).ToBeVisibleAsync();
        await Expect(notTheirs.Slides).ToHaveCountAsync(0);

        using var other = HttpAs(Pods.B, TestUser.Alex);
        using var data = await other.GetAsync($"/api/previews/{previewId}");
        data.StatusCode.ShouldBe(HttpStatusCode.NotFound, await data.Content.ReadAsStringAsync());
        using var theirPicture = await other.GetAsync(paths[0]);
        theirPicture.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private static bool IsRed(int[] colour) => colour is [> 200, < 60, < 60];
}
