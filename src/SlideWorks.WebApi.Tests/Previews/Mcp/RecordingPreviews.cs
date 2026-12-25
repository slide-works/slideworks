using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Mcp;

// FakePreviews, keeping how each run was ended: whether it finished, and whether the token it was ended with was
// already cancelled. Ended completes on the first end.
public sealed class RecordingPreviews : IPreviews
{
    private readonly TaskCompletionSource<(bool Done, bool Cancelled)> _ended = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public FakePreviews Fake { get; } = new();

    public Task<(bool Done, bool Cancelled)> Ended => _ended.Task;

    public Task<PreviewRef> OpenAsync(ICurrentActor actor, string key, string? pageName, CancellationToken ct)
        => Fake.OpenAsync(actor, key, pageName, ct);

    public Task<PreviewRun> StartAsync(string previewId, PreviewSlides slides, CancellationToken ct) => Fake.StartAsync(previewId, slides, ct);

    public Task<bool> SlideDrawingAsync(PreviewRun run, int number, CancellationToken ct) => Fake.SlideDrawingAsync(run, number, ct);

    public Task<bool> SlideDrawnAsync(PreviewRun run, int number, RenderedSlide drawn, CancellationToken ct)
        => Fake.SlideDrawnAsync(run, number, drawn, ct);

    public Task<bool> SlideFailedAsync(PreviewRun run, int number, string error, CancellationToken ct)
        => Fake.SlideFailedAsync(run, number, error, ct);

    public Task<bool> EndAsync(PreviewRun run, bool done, CancellationToken ct)
    {
        _ended.TrySetResult((done, ct.IsCancellationRequested));
        return Fake.EndAsync(run, done, ct);
    }

    public Task<PreviewView> ReadAsync(ICurrentActor actor, string id, CancellationToken ct) => Fake.ReadAsync(actor, id, ct);

    public Task<byte[]> PictureAsync(ICurrentActor actor, string id, int number, CancellationToken ct)
        => Fake.PictureAsync(actor, id, number, ct);

    public Task<IReadOnlyList<PreviewPicture>> PicturesAsync(PreviewRun run, CancellationToken ct) => Fake.PicturesAsync(run, ct);

    public Task<IReadOnlyList<string>> MissingImagesAsync(string previewId, IReadOnlyList<string> names, CancellationToken ct)
        => Fake.MissingImagesAsync(previewId, names, ct);
}
