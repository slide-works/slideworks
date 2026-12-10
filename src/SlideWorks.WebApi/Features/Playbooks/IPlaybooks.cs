using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// Playbooks: the saved procedures an agent runs to build a deck. Used by the app's routes and the MCP tools alike, so the
// rules live in one place. A playbook the actor may not see is NotFoundException; a refusal is PlaybookRefusedException.
// Writes check the owner, then the revision, then validation, and write in one transaction; a refusal writes nothing.
public interface IPlaybooks
{
    // The actor's own playbooks and those shared with them.
    Task<PlaybooksView> ListAsync(ICurrentActor actor);

    Task<PlaybookEditorView> GetAsync(ICurrentActor actor, string id);

    // A new Private playbook owned by the actor.
    Task<PlaybookEditorView> CreateAsync(ICurrentActor actor, PlaybookWrite write);

    // Owner only. A null patch field keeps the value; revision null (MCP only) means the current one.
    Task<PlaybookEditorView> UpdateAsync(ICurrentActor actor, string id, PlaybookPatch patch, long? revision);

    // Owner only; a soft delete.
    Task DeleteAsync(ICurrentActor actor, string id);

    // A private copy the actor owns.
    Task<PlaybookEditorView> DuplicateAsync(ICurrentActor actor, string id);

    // By id (pbk_...) or short name (D17).
    Task<PlaybookResolution> ResolveAsync(ICurrentActor actor, string idOrShortName);
}
