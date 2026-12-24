using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews;

// Which IPreviews the app gets, by SLIDEWORKS_SERVER_PREVIEWS.
public sealed class PreviewsRegistration : IComponentFactory<IPreviews>
{
    public IPreviews Build(IComponentResolver c) => c.Resolve<ServerPreviews>().On ? new NotBuilt() : new NoPreviews();

    // TODO: replaced by the previews over the Postgres tables.
    private sealed class NotBuilt : IPreviews
    {
        private const string NOT_BUILT = "Page previews are not built yet.";

        public Task<PreviewRef> OpenAsync(ICurrentActor actor, string key, string? pageName, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<PreviewRun> StartAsync(string previewId, PreviewSlides slides, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> SlideDrawingAsync(PreviewRun run, int number, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> SlideDrawnAsync(PreviewRun run, int number, RenderedSlide drawn, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> SlideFailedAsync(PreviewRun run, int number, string error, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> EndAsync(PreviewRun run, bool done, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<PreviewView> ReadAsync(ICurrentActor actor, string id, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<byte[]> PictureAsync(ICurrentActor actor, string id, int number, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<IReadOnlyList<PreviewPicture>> PicturesAsync(PreviewRun run, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task<IReadOnlyList<string>> MissingImagesAsync(string previewId, IReadOnlyList<string> names, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);
    }
}
