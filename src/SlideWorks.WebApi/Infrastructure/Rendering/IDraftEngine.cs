namespace SlideWorks.WebApi.Infrastructure.Rendering;

// Draws what is not saved: a slide, a picture or a custom layout, on the draft, picture and layout pages, in the shared headless browser. It
// throws what IRenderEngine throws. It takes no slot of that engine; the queue's workers are the limit, and
// DirectDraws for a layout.
public interface IDraftEngine
{
    Task<RenderedSlide> DrawSlideAsync(DraftSlideDrawing drawing, CancellationToken ct);

    Task<RenderedPicture> DrawPictureAsync(PictureDrawing drawing, CancellationToken ct);

    Task<RenderedLayout> DrawLayoutAsync(LayoutDrawing drawing, CancellationToken ct);
}
