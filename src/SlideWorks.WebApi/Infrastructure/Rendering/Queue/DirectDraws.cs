namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// IServerDraws with server previews off: the five drawings go straight to the engine, as they always have, and a custom layout to the draft engine. Nothing asks
// for a page slide or a picture then.
public sealed class DirectDraws(IRenderEngine engine, IDraftEngine drafts) : IServerDraws, IDisposable
{
    private const string OFF = "Server previews are off.";

    // The draft engine has no limit of its own, and there is no queue here to be one.
    private readonly SemaphoreSlim _layouts = new(1, 1);

    public Task<byte[]> RenderCardAsync(string deckId, CancellationToken ct) => engine.RenderCardAsync(deckId, ct);

    public Task<byte[]> RenderGenericCardAsync(CancellationToken ct) => engine.RenderGenericCardAsync(ct);

    public Task<RenderedSlide> RenderSlideAsync(string deckId, int slide, string? language, TimeSpan wait, CancellationToken ct)
        => engine.RenderSlideAsync(deckId, slide, language, ct);

    public Task<byte[]> RenderPdfAsync(string deckId, CancellationToken ct) => engine.RenderPdfAsync(deckId, ct);

    public Task<double> MeasureFontAsync(byte[] woff2, CancellationToken ct) => engine.MeasureFontAsync(woff2, ct);

    public async Task<RenderedLayout> RenderLayoutAsync(LayoutWork work, TimeSpan wait, CancellationToken ct)
    {
        if (!await _layouts.WaitAsync(wait, ct))
        {
            throw new DrawBusyException();
        }

        try
        {
            return await drafts.DrawLayoutAsync(new LayoutDrawing(work.TemplateId, work.SubjectJson), ct);
        }
        finally
        {
            _layouts.Release();
        }
    }

    public Task<RenderedSlide> RenderPageSlideAsync(PageSlideWork work, TimeSpan wait, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<RenderedPicture> RenderPictureAsync(PictureWork work, TimeSpan wait, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public void Dispose() => _layouts.Dispose();
}
