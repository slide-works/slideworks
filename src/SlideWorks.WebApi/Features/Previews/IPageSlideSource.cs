using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Previews;

// What one slide of a page preview run needs to be drawn; null when a newer run has started.
public interface IPageSlideSource
{
    Task<DraftSlideDrawing?> LoadAsync(PageSlideWork work, CancellationToken ct);
}
