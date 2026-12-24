using System.Buffers.Binary;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.AcceptanceTests.Render;

// The draft engine for real (SW-1720 C5): the running app's engine draws an unsaved slide and a picture on the draft and
// picture pages in headless Chromium.
[TestFixture]
public class DraftEngineTests
{
    private const string IMAGE_NAME = "chart.png";

    // 64 x 64, one colour each.
    private const string RED = "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsEty/UMZxgi+hcEKLNO+FgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGBywLPLIEA68ZURwAAAABJRU5ErkJggg==";
    private const string BLUE = "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAUElEQVR42u3PQQkAAAgEsEtiEvunMIwRfAuDFViq57UICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICFwWtHVhHrbirsAAAAAASUVORK5CYII=";

    // The waterfall sample of contracts/pictures/waterfall.md.
    private const string WATERFALL = """
        {"kind":"waterfall","slot":"image","surface":"light","data":{"start":{"label":"January","value":2480},
         "steps":[{"label":"Smaller images","change":-520},{"label":"Edge cache","change":-610},{"label":"Old scripts removed","change":-390},
         {"label":"Consent banner","change":140},{"label":"Batched queries","change":-280}],
         "end":{"label":"December"},"unit":"ms","better":"down"}}
        """;

    private static IDraftEngine Engine => AcceptanceApp.Services.GetRequiredService<IDraftEngine>();

    [Test]
    public async Task DrawSlide_WhenOneOfThree_ShouldDrawThatSlideWithItsNumber()
    {
        var a = Quote("Small batches ship sooner.");
        var b = Quote("Measure what the customer sees.");

        var second = await DrawSlideAsync([a, b, a], 2);
        var sameAmongOthers = await DrawSlideAsync([b, b, b], 2);
        var third = await DrawSlideAsync([b, b, b], 3);

        PngSize(second.Png).ShouldBe((1920, 1080));
        second.Png.ShouldBe(sameAmongOthers.Png, "Slide 2 of three should be the only one drawn.");
        third.Png.SequenceEqual(sameAmongOthers.Png).ShouldBeFalse("The slide number should show.");
    }

    [Test]
    public async Task DrawSlide_WhenItNamesAnImage_ShouldShowIt()
    {
        var slide = """{"layout":"image","slots":{"headline":"Release numbers","image":{"image":"chart.png","alt":"A chart"}}}""";

        var red = await DrawSlideAsync([slide], 1, Image(Convert.FromBase64String(RED)));
        var blue = await DrawSlideAsync([slide], 1, Image(Convert.FromBase64String(BLUE)));

        PngSize(red.Png).ShouldBe((1920, 1080));
        red.Png.SequenceEqual(blue.Png).ShouldBeFalse("The two images drew the same slide.");
    }

    [Test]
    public async Task DrawSlide_WhenAnImageIsBroken_ShouldFailWithoutTheToken()
    {
        var slide = """{"layout":"image","slots":{"headline":"Release numbers","image":{"image":"chart.png","alt":"A chart"}}}""";

        var error = await Should.ThrowAsync<RenderingFailedException>(() => DrawSlideAsync([slide], 1, Image("not a picture"u8.ToArray())));

        error.Reason.ShouldStartWith("image ");
        error.ToString().ShouldNotContain("token=");
    }

    [Test]
    public async Task DrawPicture_WhenWaterfall_ShouldBeTwiceTheSlotSize()
    {
        await using var scope = AcceptanceApp.Services.CreateAsyncScope();
        var template = await scope.ServiceProvider.GetRequiredService<ITemplates>().FindAsync("talk", null, CancellationToken.None);
        var look = JsonSerializer.Serialize(scope.ServiceProvider.GetRequiredService<TemplateLooks>().Of(template!), JsonSerializerOptions.Web);

        var picture = await Engine.DrawPictureAsync(new PictureDrawing(WATERFALL, "talk", null, look, []), CancellationToken.None);

        (picture.Width, picture.Height).ShouldBe((3360, 1160));
        PngSize(picture.Png).ShouldBe((3360, 1160));
    }

    private static string Quote(string text) => $$$"""{"layout":"quote","slots":{"quote":"{{{text}}}","attribution":"Sam Rivera"}}""";

    private static DrawFile Image(byte[] bytes) => new(IMAGE_NAME, "image/png", _ => Task.FromResult<Stream>(new MemoryStream(bytes)));

    private static Task<RenderedSlide> DrawSlideAsync(string[] slides, int number, params DrawFile[] files)
    {
        var drawing = new DraftSlideDrawing("talk", 0, "Release numbers", $"[{string.Join(',', slides)}]", number, [.. files.Select(file => file.Name)], files);
        return Engine.DrawSlideAsync(drawing, CancellationToken.None);
    }

    private static (int Width, int Height) PngSize(byte[] png) =>
        (BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16, 4)), BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(20, 4)));
}
