using SlideWorks.WebApi.Features.Previews.Data;

namespace SlideWorks.WebApi.Features.Previews.Views;

// The preview page (page-preview.json). PageId is null for a page never saved, and Template until a first run. Deleted
// is the server's words for when the preview goes, such as "today at 14:20", in the person's time zone.
public sealed record PreviewView(
    string Id,
    string PageName,
    string? PageId,
    string? Template,
    PreviewState State,
    string Deleted,
    IReadOnlyList<PreviewSlideView> Slides);
