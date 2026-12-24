namespace SlideWorks.WebApi.Features.Pages.Views;

// The answer to a visibility change. Applied is false when the request was not
// confirmed. OthersLosing counts other people's live playbooks that use the page; PlaybooksMadePrivate are the owner's own
// public playbooks that go private with it.
public sealed record PageVisibilityView(Visibility Visibility, bool Applied, int OthersLosing, IReadOnlyList<PagePlaybookName> PlaybooksMadePrivate);
