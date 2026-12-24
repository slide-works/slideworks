using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

// page-preview.json against the view record and against the two routes, served by FakePreviews.
[TestFixture]
[CancelAfter(60000)]
public class PagePreviewShapeTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddSingleton<IPreviews, FakePreviews>();

    [Test]
    public void View_WhenSerialised_ShouldMatchTheSample()
    {
        var view = new PreviewView(
            "pv_T4nq8LxW2c", "Release numbers", "pg_K3m9QaV2xR8t", "Talk", PreviewState.Drawing, "tomorrow at 14:20",
            [
                new PreviewSlideView(1, "Release 4.2 shipped 23 items", PreviewSlideState.Drawn, "Say what the numbers cover before you read them out.",
                    "The first slide carries every field, for the shape check.", ["Text is close to the footer."], "/api/previews/pv_T4nq8LxW2c/slides/1/picture?v=1"),
                new PreviewSlideView(2, "What shipped", PreviewSlideState.Drawing, null, null, [], null),
                new PreviewSlideView(3, "Went out, held back", PreviewSlideState.Waiting, null, null, [], null),
                new PreviewSlideView(4, "Known problems", PreviewSlideState.Refused, null, "rows: at most 8. This table has 14.", [], null),
                new PreviewSlideView(5, "Next release", PreviewSlideState.Failed, null, "Rendering failed: the slide took too long to draw.", [], null),
            ]);
        var options = Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

        var json = JsonSerializer.SerializeToElement(view, options);

        var example = JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "page-preview.json")));
        JsonShape.AssertMatches(json, "page-preview.json", ScreenShapes.PagePreview);
        JsonNode.DeepEquals(JsonNode.Parse(json.GetRawText()), JsonNode.Parse(example.GetRawText())).ShouldBeTrue(json.GetRawText());
    }

    [Test]
    public async Task Get_WhenThePreviewIsThere_ShouldAnswerItsShape()
    {
        var json = await Client.GetFromJsonAsync<JsonElement>($"/api/previews/{FakePreviews.ID}");

        JsonShape.AssertMatches(json, "page-preview.json", ScreenShapes.PagePreview);
        json.GetProperty("state").GetString().ShouldBe("drawing");
        json.GetProperty("slides").GetArrayLength().ShouldBe(5);
    }

    [Test]
    public async Task GetPicture_WhenTheSlideHasOne_ShouldAnswerAPngThatIsNeverStored()
    {
        using var response = await Client.GetAsync($"/api/previews/{FakePreviews.ID}/slides/1/picture");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("image/png");
        response.Headers.CacheControl!.ToString().ShouldBe("no-store, private");
        (await response.Content.ReadAsByteArrayAsync()).ShouldBe(FakeRenderEngine.PNG);
    }
}
