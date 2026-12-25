using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews;

// IPreviews with server previews off: there is no preview to read, and nothing opens or draws one. PreviewsRegistration
// picks between this and the on side.
[RegisterPerRequest(For = typeof(IPreviews), Factory = typeof(PreviewsRegistration))]
public sealed class NoPreviews : IPreviews
{
    private const string OFF = "Server previews are off.";

    public Task<PreviewRef> OpenAsync(ICurrentActor actor, string key, string? pageName, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<PreviewRun> StartAsync(string previewId, PreviewSlides slides, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<bool> SlideDrawingAsync(PreviewRun run, int number, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<bool> SlideDrawnAsync(PreviewRun run, int number, RenderedSlide drawn, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<bool> SlideFailedAsync(PreviewRun run, int number, string error, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<bool> EndAsync(PreviewRun run, bool done, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<PreviewView> ReadAsync(ICurrentActor actor, string id, CancellationToken ct)
        => throw new NotFoundException(DraftRenders.NOT_FOUND);

    public Task<byte[]> PictureAsync(ICurrentActor actor, string id, int number, CancellationToken ct)
        => throw new NotFoundException(DraftRenders.NOT_FOUND);

    public Task<IReadOnlyList<PreviewPicture>> PicturesAsync(PreviewRun run, CancellationToken ct)
        => throw new InvalidOperationException(OFF);

    public Task<IReadOnlyList<string>> MissingImagesAsync(string previewId, IReadOnlyList<string> names, CancellationToken ct)
        => throw new InvalidOperationException(OFF);
}
