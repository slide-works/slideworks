using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// Who may use a playbook. GetAsync and SetAsync are the owner's only. A playbook the actor may not see is
// NotFoundException.
public interface IPlaybookSharing
{
    Task<PlaybookSharingView> GetAsync(ICurrentActor actor, string id);

    Task<PlaybookSharingView> SetAsync(ICurrentActor actor, string id, PlaybookSharingUpdate update);

    // The playbook's page at /pb/{id}. The actor must be signed in (D26).
    Task<PlaybookPublicView> PublicAsync(ICurrentActor actor, string id);

    // A signed-in person adds a playbook shared by link to their "Shared with you", once (D22).
    Task UseAsync(ICurrentActor actor, string id);
}
