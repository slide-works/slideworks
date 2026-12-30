namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// What features call to have something drawn, in place of IRenderEngine. With server previews off it draws at once in
// this process (DirectDraws); with them on it goes through the drawing queue (QueuedDraws). The first five have the
// results and exceptions of IRenderEngine's. With them on, a call can also throw DrawBusyException.
public interface IServerDraws
{
    Task<byte[]> RenderCardAsync(string deckId, CancellationToken ct);

    Task<byte[]> RenderGenericCardAsync(CancellationToken ct);

    // wait is how long the caller waits for the drawing before TimeoutException; only the queue needs it.
    Task<RenderedSlide> RenderSlideAsync(string deckId, int slide, string? language, TimeSpan wait, CancellationToken ct);

    Task<byte[]> RenderPdfAsync(string deckId, CancellationToken ct);

    Task<double> MeasureFontAsync(byte[] woff2, CancellationToken ct);

    // A custom layout, drawn and measured as its review page does. With server previews off it is drawn in this process, one
    // at a time, and DrawBusyException says that wait ran out before its turn.
    Task<RenderedLayout> RenderLayoutAsync(LayoutWork work, TimeSpan wait, CancellationToken ct);

    // One slide of a page preview. Only with server previews on.
    Task<RenderedSlide> RenderPageSlideAsync(PageSlideWork work, TimeSpan wait, CancellationToken ct);

    // One picture. Only with server previews on.
    Task<RenderedPicture> RenderPictureAsync(PictureWork work, TimeSpan wait, CancellationToken ct);
}
