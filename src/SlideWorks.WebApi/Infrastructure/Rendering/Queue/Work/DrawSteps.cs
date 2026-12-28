using System.Globalization;
using System.Text.Json;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Previews;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// One DrawWork to what it makes, through the engines. It throws what the engines throw.
public sealed class DrawSteps(
    IRenderEngine engine,
    IDraftEngine drafts,
    IPageSlideSource pageSlides,
    IPreviewFiles previewFiles,
    IBlobStore blobs)
{
    // A page slide of a run that a newer one has replaced.
    public const string REPLACED = "A newer preview of this page replaced this one.";

    // Preview.Key of image_guide's screenshots.
    private const string PICTURES_KEY = "pictures";
    private const string PDF_TYPE = "application/pdf";

    public async Task<DrawnResult> DrawAsync(DrawWork work, CancellationToken ct) => work switch
    {
        DeckSlideWork slide => Slide(await engine.RenderSlideAsync(slide.DeckId, slide.Slide, slide.Language, ct)),
        PageSlideWork slide => Slide(await DrawPageSlideAsync(slide, ct)),
        PictureWork picture => Picture(await DrawPictureAsync(picture, ct)),
        LayoutWork layout => Layout(await drafts.DrawLayoutAsync(new LayoutDrawing(layout.TemplateId, layout.SubjectJson), ct)),
        // The generic card shows the public host. A worker has no request to read it from, so with server previews on,
        // Development needs SLIDEWORKS_PUBLIC_URL too.
        CardWork { DeckId: null } => Png(await engine.RenderGenericCardAsync(ct)),
        CardWork card => Png(await engine.RenderCardAsync(card.DeckId, ct)),
        PdfWork pdf => new DrawnResult(await engine.RenderPdfAsync(pdf.DeckId, ct), PDF_TYPE, null),
        FontWork font => new DrawnResult(null, null, (await MeasureAsync(font, ct)).ToString("R", CultureInfo.InvariantCulture)),
        _ => throw new InvalidOperationException($"No way to draw {work.GetType().Name}."),
    };

    private async Task<RenderedSlide> DrawPageSlideAsync(PageSlideWork work, CancellationToken ct)
    {
        var drawing = await pageSlides.LoadAsync(work, ct) ?? throw new RenderingFailedException(REPLACED);
        return await drafts.DrawSlideAsync(drawing, ct);
    }

    private async Task<RenderedPicture> DrawPictureAsync(PictureWork work, CancellationToken ct)
    {
        var files = await previewFiles.FilesAsync(work.OwnerId, PICTURES_KEY, work.FileNames, ct);
        return await drafts.DrawPictureAsync(new PictureDrawing(work.PictureJson, work.TemplateRef, work.TemplateVersion, work.LookJson, files), ct);
    }

    private async Task<double> MeasureAsync(FontWork work, CancellationToken ct)
    {
        var blob = await blobs.GetAsync(work.BlobKey, ct) ?? throw new InvalidOperationException("The font's bytes are gone.");
        await using var content = blob.Content;
        using var bytes = new MemoryStream();
        await content.CopyToAsync(bytes, ct);
        return await engine.MeasureFontAsync(bytes.ToArray(), ct);
    }

    private static DrawnResult Slide(RenderedSlide slide) =>
        new(slide.Png, ImageTypes.PNG, JsonSerializer.Serialize(slide.Findings, FindingJson.Options));

    private static DrawnResult Picture(RenderedPicture picture) =>
        new(picture.Png, ImageTypes.PNG, JsonSerializer.Serialize(new PictureSize(picture.Width, picture.Height)));

    private static DrawnResult Layout(RenderedLayout layout) =>
        new(layout.Png, ImageTypes.PNG, JsonSerializer.Serialize(layout.Measurement, JsonSerializerOptions.Web));

    private static DrawnResult Png(byte[] png) => new(png, ImageTypes.PNG, null);
}
