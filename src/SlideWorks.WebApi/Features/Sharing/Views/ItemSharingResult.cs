using SlideWorks.WebApi.Features.Pages.Views;

namespace SlideWorks.WebApi.Features.Sharing.Views;

// The answer to a sharing PUT. Applied is false when a change that needs Confirm came without it. OthersLosing counts other
// people's playbooks that show the page now and won't after the change.
public sealed record ItemSharingResult(bool Applied, int OthersLosing, IReadOnlyList<PagePlaybookName> PlaybooksMadePrivate, ItemSharingView Sharing);
