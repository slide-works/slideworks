using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Previews;

public static class PageSlideSourceRegistration
{
    public static IServiceCollection AddPageSlideSource(this IServiceCollection services) =>
        services.AddScoped<IPageSlideSource, NotBuilt>();

    // TODO: replaced by the source over the preview tables.
    private sealed class NotBuilt : IPageSlideSource
    {
        public Task<DraftSlideDrawing?> LoadAsync(PageSlideWork work, CancellationToken ct)
            => throw new NotSupportedException("Page previews are not built yet.");
    }
}
