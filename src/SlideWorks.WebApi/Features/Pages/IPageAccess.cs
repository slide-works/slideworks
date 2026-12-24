using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages;

// Who can see and change a page (SW-1430 C1). The one place the rule lives.
public interface IPageAccess
{
    // The page when it is live and the caller may see it, else null.
    Task<PageRecord?> FindVisibleAsync(ICurrentActor actor, string id);

    // The live pages the caller owns, plus other people's Public ones and Named ones the caller is on the list of.
    IQueryable<PageRecord> VisibleTo(ICurrentActor actor);

    // Whether the caller owns this live page. Deleting, sharing and visibility are the owner's alone; an agent acts for its presenter.
    bool IsOwner(ICurrentActor actor, PageRecord page);

    // Whether the caller may save changes to it: its owner, or someone with Can edit.
    Task<bool> CanEditAsync(ICurrentActor actor, PageRecord page);
}
