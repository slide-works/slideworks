using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue;

// A draft engine whose layouts wait for Finish.
public sealed class HeldLayouts : IDraftEngine
{
    public TaskCompletionSource Finish { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task<RenderedSlide> DrawSlideAsync(DraftSlideDrawing drawing, CancellationToken ct) => throw new NotSupportedException();

    public Task<RenderedPicture> DrawPictureAsync(PictureDrawing drawing, CancellationToken ct) => throw new NotSupportedException();

    public async Task<RenderedLayout> DrawLayoutAsync(LayoutDrawing drawing, CancellationToken ct)
    {
        await Finish.Task;
        return new RenderedLayout([.. Support.FakeRenderEngine.PNG], new([], []));
    }
}
