namespace SlideWorks.WebApi.Features.Pages;

// One live playbook with a part on a page, the page being one that playbook's owner can view.
public sealed record PageUse(string PageId, string PlaybookId, Guid PlaybookOwnerId, string PlaybookName, Visibility PlaybookVisibility);
