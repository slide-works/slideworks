using SlideWorks.WebApi.Features.Sharing.Views;
namespace SlideWorks.WebApi.Features.Pages.Views;

// One page on the pages list, and a candidate of PageResolution. Owner is a display name, null on the actor's own. Length
// is the text's length. Updated is pre-formatted, such as "2 min ago".
public sealed record PageRowView(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    Visibility Visibility,
    string? Owner,
    PageUsedInCounts UsedIn,
    int Length,
    string Updated,
    int Files,
    bool CanEdit,
    string? Through,
    SharingCounts? Shared,
    string Source);
