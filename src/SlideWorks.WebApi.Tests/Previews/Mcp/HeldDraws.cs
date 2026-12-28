using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Mcp;

// FakeServerDraws, except that the page slide numbered Hold never finishes: it waits for its caller to give up. Held
// completes when that slide is reached.
public sealed class HeldDraws(FakeServerDraws inner) : IServerDraws
{
    public int? Hold { get; set; }

    public TaskCompletionSource<bool> Held { get; private set; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Release()
    {
        Hold = null;
        Held = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public Task<byte[]> RenderCardAsync(string deckId, CancellationToken ct) => inner.RenderCardAsync(deckId, ct);

    public Task<byte[]> RenderGenericCardAsync(CancellationToken ct) => inner.RenderGenericCardAsync(ct);

    public Task<RenderedSlide> RenderSlideAsync(string deckId, int slide, string? language, TimeSpan wait, CancellationToken ct)
        => inner.RenderSlideAsync(deckId, slide, language, wait, ct);

    public Task<byte[]> RenderPdfAsync(string deckId, CancellationToken ct) => inner.RenderPdfAsync(deckId, ct);

    public Task<double> MeasureFontAsync(byte[] woff2, CancellationToken ct) => inner.MeasureFontAsync(woff2, ct);

    public async Task<RenderedSlide> RenderPageSlideAsync(PageSlideWork work, TimeSpan wait, CancellationToken ct)
    {
        if (work.Number == Hold)
        {
            Held.TrySetResult(true);
            await Task.Delay(Timeout.InfiniteTimeSpan, ct);
        }
        return await inner.RenderPageSlideAsync(work, wait, ct);
    }

    public Task<RenderedPicture> RenderPictureAsync(PictureWork work, TimeSpan wait, CancellationToken ct)
        => inner.RenderPictureAsync(work, wait, ct);

    public Task<RenderedLayout> RenderLayoutAsync(LayoutWork work, TimeSpan wait, CancellationToken ct)
        => inner.RenderLayoutAsync(work, wait, ct);
}
