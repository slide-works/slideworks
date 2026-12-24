using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews;

// Page previews: one per person and key (a page id, "new" for text with no saved page, or "pictures" for image_guide's
// screenshots). A run replaces the slides in place, so the address stays the same. Each write of a run names it and
// answers false, having done nothing, once a newer run has started. With server previews off, ReadAsync and PictureAsync
// find nothing and nothing else is called.
public interface IPreviews
{
    // The person's preview of this key, made when there is none. pageName is null for the pictures key.
    Task<PreviewRef> OpenAsync(ICurrentActor actor, string key, string? pageName, CancellationToken ct);

    // Starts a run. A slide whose hash is unchanged keeps its picture and findings. NotFoundException when the preview is
    // gone or expired: open it again.
    Task<PreviewRun> StartAsync(string previewId, PreviewSlides slides, CancellationToken ct);

    Task<bool> SlideDrawingAsync(PreviewRun run, int number, CancellationToken ct);

    Task<bool> SlideDrawnAsync(PreviewRun run, int number, RenderedSlide drawn, CancellationToken ct);

    // A slide that could not be drawn, with the reason the person and the agent are told.
    Task<bool> SlideFailedAsync(PreviewRun run, int number, string error, CancellationToken ct);

    // done false: the run stopped before every slide was drawn.
    Task<bool> EndAsync(PreviewRun run, bool done, CancellationToken ct);

    // NotFoundException unless the preview is the actor's own, unexpired and not the pictures one.
    Task<PreviewView> ReadAsync(ICurrentActor actor, string id, CancellationToken ct);

    // The slide's PNG, under the same rule as ReadAsync; NotFoundException too when the slide has no picture.
    Task<byte[]> PictureAsync(ICurrentActor actor, string id, int number, CancellationToken ct);

    // The pictures and findings of the run's drawn and kept slides, by number, for the tool's answer; an empty list once a
    // newer run has started.
    Task<IReadOnlyList<PreviewPicture>> PicturesAsync(PreviewRun run, CancellationToken ct);

    // The names that are neither an uploaded file of this preview nor the id of an unexpired picture draft of its owner.
    // NotFoundException when the preview is gone or expired.
    Task<IReadOnlyList<string>> MissingImagesAsync(string previewId, IReadOnlyList<string> names, CancellationToken ct);
}
