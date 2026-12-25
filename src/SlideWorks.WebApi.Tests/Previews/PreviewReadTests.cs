using System.Net;
using System.Text.Json;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

[TestFixture]
[CancelAfter(60000)]
public class PreviewReadTests : PreviewFixture
{
    private const string PAGE = "pg_K3m9QaV2xR8t";

    [Test]
    public async Task Get_WhenNotTheOwner_ShouldBeNotFound()
    {
        var preview = await OpenAsync(PAGE);
        await DrawAsync(await StartAsync(preview.Id, PLAIN));

        var answers = new List<(HttpStatusCode, string)>();
        foreach (var user in new[] { TestUser.Alex, TestUser.Ada })
        {
            using var client = ClientFor(user);
            foreach (var route in new[] { $"/api/previews/{preview.Id}", $"/api/previews/{preview.Id}/slides/1/picture", "/api/previews/pv_0000000000" })
            {
                using var response = await client.GetAsync(route);
                answers.Add((response.StatusCode, await response.Content.ReadAsStringAsync()));
            }
        }
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var signedOut = await anonymous.GetAsync($"/api/previews/{preview.Id}");
        using var signedOutUnknown = await anonymous.GetAsync("/api/previews/pv_0000000000");

        answers.Count.ShouldBe(6);
        answers.Distinct().ShouldHaveSingleItem().ShouldBe((HttpStatusCode.NotFound, """{"error":"Preview not found"}"""));
        (signedOut.StatusCode, signedOutUnknown.StatusCode).ShouldBe((HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized));
        (await Client.GetAsync($"/api/previews/{preview.Id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Get_WhenExpired_ShouldBeNotFound()
    {
        var preview = await OpenAsync("new");
        await DrawAsync(await StartAsync(preview.Id, PLAIN));

        Clock.Advance(TimeSpan.FromHours(24) - TimeSpan.FromSeconds(1));
        using var before = await Client.GetAsync($"/api/previews/{preview.Id}");
        Clock.Advance(TimeSpan.FromSeconds(1));
        using var view = await Client.GetAsync($"/api/previews/{preview.Id}");
        using var picture = await Client.GetAsync($"/api/previews/{preview.Id}/slides/1/picture");

        before.StatusCode.ShouldBe(HttpStatusCode.OK);
        (view.StatusCode, picture.StatusCode).ShouldBe((HttpStatusCode.NotFound, HttpStatusCode.NotFound));
    }

    [Test]
    public async Task Get_WhenThePicturesKey_ShouldBeNotFound()
    {
        var preview = await OpenAsync("pictures");

        using var response = await Client.GetAsync($"/api/previews/{preview.Id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenDrawing_ShouldMatchThePagePreviewShape()
    {
        var preview = await OpenAsync(PAGE);
        var sent = Sent(PLAIN, OTHER, Slide("Third"), Slide("Fourth"), Slide("Fifth"));
        sent = sent with { Slides = [.. sent.Slides.Select(s => s.Number == 4 ? s with { Refusal = "rows: at most 8" } : s with { Notes = "Say it." })] };
        var run = await PreviewsAsync(previews => previews.StartAsync(preview.Id, sent, default));
        var drawn = new RenderedSlide(FakeRenderEngine.PNG.ToArray(),
        [
            new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "headline", "Text is close to the footer."),
            new SlideFinding(1, FindingRule.TextOnImage, FindingSeverity.Note, FindingSource.Measured, "headline", "Look at it."),
        ]);
        await PreviewsAsync(previews => previews.SlideDrawnAsync(run, 1, drawn, default));
        await PreviewsAsync(previews => previews.SlideDrawingAsync(run, 2, default));
        await PreviewsAsync(previews => previews.SlideFailedAsync(run, 5, "Rendering failed: page error", default));

        var view = await ViewAsync(preview.Id);
        var slides = view.GetProperty("slides").EnumerateArray().ToList();
        using var picture = await Client.GetAsync(slides[0].GetProperty("picture").GetString());

        JsonShape.AssertMatches(view, "page-preview.json", ScreenShapes.PagePreview);
        run.ToDraw.ShouldBe([1, 2, 3, 5]);
        (view.GetProperty("pageName").GetString(), view.GetProperty("pageId").GetString(), view.GetProperty("template").GetString(), view.GetProperty("state").GetString())
            .ShouldBe(("Release numbers", PAGE, "Talk", "drawing"));
        view.GetProperty("deleted").GetString().ShouldNotBeNull().ShouldMatch("^(today|tomorrow) at [0-2][0-9]:[0-5][0-9]$");
        slides.Select(s => s.GetProperty("state").GetString()).ShouldBe(["drawn", "drawing", "waiting", "refused", "failed"]);
        slides.Select(s => s.GetProperty("error").GetString()).ShouldBe([null, null, null, "rows: at most 8", "Rendering failed: page error"]);
        slides.Select(s => s.GetProperty("notes").GetString()).ShouldBe(["Say it.", "Say it.", "Say it.", null, "Say it."]);
        slides[0].GetProperty("warnings").EnumerateArray().Select(w => w.GetString()).ShouldBe(["Text is close to the footer."]);
        (await picture.Content.ReadAsByteArrayAsync()).ShouldBe(FakeRenderEngine.PNG.ToArray());
        picture.Headers.CacheControl!.ToString().ShouldBe("no-store, private");
    }
}
