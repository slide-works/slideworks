using SlideWorks.WebApi.Features.Previews.Store;

namespace SlideWorks.WebApi.Features.Previews;

public static class PageSlideSourceRegistration
{
    // Only drawing calls it, and nothing draws a page slide with server previews off.
    public static IServiceCollection AddPageSlideSource(this IServiceCollection services) =>
        services.AddScoped<IPageSlideSource, StoredPageSlideSource>();
}
