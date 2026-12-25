using System.Collections.Concurrent;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Tests.Support;

// The test double for IDraftEngine, swapped in on every test host by TestAppFactory. It answers FakeRenderEngine's PNG,
// records each drawing and throws on demand.
public sealed class FakeDraftEngine : IDraftEngine
{
    private readonly ConcurrentQueue<DraftSlideDrawing> _slides = new();
    private readonly ConcurrentQueue<PictureDrawing> _pictures = new();

    public IReadOnlyList<DraftSlideDrawing> Slides => [.. _slides];

    public IReadOnlyList<PictureDrawing> Pictures => [.. _pictures];

    // When set, every drawing throws this, after it is recorded.
    public Exception? ThrowOnDraw { get; set; }

    public Task<RenderedSlide> DrawSlideAsync(DraftSlideDrawing drawing, CancellationToken ct)
    {
        _slides.Enqueue(drawing);
        return ThrowOnDraw == null
            ? Task.FromResult(new RenderedSlide(FakeRenderEngine.PNG.ToArray(), []))
            : Task.FromException<RenderedSlide>(ThrowOnDraw);
    }

    public Task<RenderedPicture> DrawPictureAsync(PictureDrawing drawing, CancellationToken ct)
    {
        _pictures.Enqueue(drawing);
        return ThrowOnDraw == null
            ? Task.FromResult(new RenderedPicture(FakeRenderEngine.PNG.ToArray(), FakeRenderEngine.WIDTH, FakeRenderEngine.HEIGHT))
            : Task.FromException<RenderedPicture>(ThrowOnDraw);
    }
}
