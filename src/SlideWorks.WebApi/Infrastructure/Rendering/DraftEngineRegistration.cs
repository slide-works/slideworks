namespace SlideWorks.WebApi.Infrastructure.Rendering;

public static class DraftEngineRegistration
{
    public static IServiceCollection AddDraftEngine(this IServiceCollection services) =>
        services.AddSingleton<IDraftEngine, NotBuilt>();

    // TODO: replaced by the engine that draws on the draft and picture pages.
    private sealed class NotBuilt : IDraftEngine
    {
        private const string NOT_BUILT = "The draft engine is not built yet.";

        public Task<RenderedSlide> DrawSlideAsync(DraftSlideDrawing drawing, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task<RenderedPicture> DrawPictureAsync(PictureDrawing drawing, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);
    }
}
