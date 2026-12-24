namespace SlideWorks.WebApi.Infrastructure.Rendering;

// Draws what is not saved: a slide or a picture, on the draft and picture pages, in the shared headless browser. It
// throws what IRenderEngine throws. It takes no slot of that engine; the queue's workers are the limit.
public interface IDraftEngine
{
    Task<RenderedSlide> DrawSlideAsync(DraftSlideDrawing drawing, CancellationToken ct);

    Task<RenderedPicture> DrawPictureAsync(PictureDrawing drawing, CancellationToken ct);
}
