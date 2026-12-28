using System.Collections.Concurrent;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Templates.Assets;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.Support;

// The test double for IServerDraws, for a test that swaps it in. It answers fixed bytes, records each call with the time
// the caller would wait, and throws on demand. Calls read "card:<deck>" ("card:" for the generic card),
// "slide:<deck>:<slide>[:<language>]", "pdf:<deck>", "font", "page:<preview>:<run>:<number>", "picture:<owner>"
// and "layout:<template>".
public sealed class FakeServerDraws : IServerDraws
{
    private readonly ConcurrentQueue<(string Call, TimeSpan? Wait)> _calls = new();
    private readonly ConcurrentQueue<PictureWork> _pictures = new();

    public IReadOnlyList<string> Calls => [.. _calls.Select(c => c.Call)];

    // The wait of each call, in the order of Calls; null for a call that has none.
    public IReadOnlyList<TimeSpan?> Waits => [.. _calls.Select(c => c.Wait)];

    public IReadOnlyList<PictureWork> Pictures => [.. _pictures];

    // The picture of a deck slide, by its number, for a test that tells them apart. Null: every slide gets the same bytes.
    public Func<int, byte[]>? SlidePicture { get; set; }

    // Asked about every call once it is recorded; a non-null answer is thrown. A test can also step its clock here.
    public Func<string, Exception?>? Failure { get; set; }

    // What every slide drawing measured.
    public IReadOnlyList<SlideFinding> Findings { get; set; } = [];

    public Task<byte[]> RenderCardAsync(string deckId, CancellationToken ct) => Draw($"card:{deckId}", null, FakeRenderEngine.PNG.ToArray());

    public Task<byte[]> RenderGenericCardAsync(CancellationToken ct) => Draw("card:", null, FakeRenderEngine.PNG.ToArray());

    public Task<RenderedSlide> RenderSlideAsync(string deckId, int slide, string? language, TimeSpan wait, CancellationToken ct)
        => Draw(language == null ? $"slide:{deckId}:{slide}" : $"slide:{deckId}:{slide}:{language}", wait, SlidePicture is { } picture ? Slide() with { Png = picture(slide) } : Slide());

    public Task<byte[]> RenderPdfAsync(string deckId, CancellationToken ct) => Draw($"pdf:{deckId}", null, FakeRenderEngine.PDF.ToArray());

    public Task<double> MeasureFontAsync(byte[] woff2, CancellationToken ct) => Draw("font", null, FontMeasure.REFERENCE);

    public Task<RenderedSlide> RenderPageSlideAsync(PageSlideWork work, TimeSpan wait, CancellationToken ct)
        => Draw($"page:{work.PreviewId}:{work.Run}:{work.Number}", wait, Slide());

    public Task<RenderedPicture> RenderPictureAsync(PictureWork work, TimeSpan wait, CancellationToken ct)
    {
        _pictures.Enqueue(work);
        return Draw($"picture:{work.OwnerId}", wait, new RenderedPicture(FakeRenderEngine.PNG.ToArray(), FakeRenderEngine.WIDTH, FakeRenderEngine.HEIGHT));
    }

    public Task<RenderedLayout> RenderLayoutAsync(LayoutWork work, TimeSpan wait, CancellationToken ct)
        => Draw($"layout:{work.TemplateId}", wait, new RenderedLayout(FakeRenderEngine.PNG.ToArray(), new([], [])));

    private RenderedSlide Slide() => new(FakeRenderEngine.PNG.ToArray(), Findings);

    private Task<T> Draw<T>(string call, TimeSpan? wait, T result)
    {
        _calls.Enqueue((call, wait));
        return Failure?.Invoke(call) is { } error ? Task.FromException<T>(error) : Task.FromResult(result);
    }
}
