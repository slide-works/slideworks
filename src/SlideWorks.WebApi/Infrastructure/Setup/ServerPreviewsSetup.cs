using SlideWorks.WebApi.Features.Images.Drafts.Adopt;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// The registrations behind server previews, one file per seam. Which side of a seam is used follows ServerPreviews.On,
// read when a service is resolved.
public static class ServerPreviewsSetup
{
    public static IServiceCollection AddServerPreviews(this IServiceCollection services) =>
        services
            .AddSingleton(DrawTimes.DEFAULT)
            .AddServerDraws()
            .AddDrawJobs()
            .AddDraftEngine()
            .AddPageSlideSource()
            .AddPreviewFiles()
            .AddDraftPictures();
}
