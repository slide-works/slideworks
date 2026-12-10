using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// Who can see and change a playbook (SW-1405 C2). The one place the rule lives.
public interface IPlaybookAccess
{
    // The playbook when the caller may see it, else null (a stranger, a deleted one, a private one with a stray viewer row).
    Task<PlaybookRecord?> FindVisibleAsync(ICurrentActor actor, string id);

    // The caller's own live playbooks, plus Named or Link ones that list the email as a viewer row. The email is already
    // normalised (ViewerEmails.Normalize); null for none.
    IQueryable<PlaybookRecord> VisibleTo(ICurrentActor actor, string? normalizedEmail);

    // Only the owner (D8); an agent acts for its presenter.
    bool CanEdit(ICurrentActor actor, PlaybookRecord playbook);
}
