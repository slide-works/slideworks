using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// Who can see and change a playbook (SW-1405 C2). The one place the rule lives.
public interface IPlaybookAccess
{
    // The playbook when the caller may see it, else null (a stranger, a deleted one).
    Task<PlaybookRecord?> FindVisibleAsync(ICurrentActor actor, string id);

    // The caller's own live playbooks, plus other people's Public ones and Named ones the caller is on the list of.
    IQueryable<PlaybookRecord> VisibleTo(ICurrentActor actor);

    // Whether the caller owns this live playbook. Deleting, sharing and visibility are the owner's alone; an agent acts for its presenter.
    bool IsOwner(ICurrentActor actor, PlaybookRecord playbook);

    // Whether the caller may save changes to it: its owner, someone with Can edit, or anyone when a Public one lets them.
    Task<bool> CanEditAsync(ICurrentActor actor, PlaybookRecord playbook);
}
