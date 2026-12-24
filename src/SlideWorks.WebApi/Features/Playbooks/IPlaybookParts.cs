using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// A playbook's ordered parts (SW-1430 C3): pages by reference, plus the playbook's own text. A playbook with no rows is its
// own text alone (D19). Every method is async.
public interface IPlaybookParts
{
    // The parts for a playbook the caller has already found visible, the own text read from its row. Never empty.
    Task<IReadOnlyList<ResolvedPart>> ResolveAsync(ICurrentActor actor, string playbookId);

    // The editor's parts. Never empty.
    Task<IReadOnlyList<PlaybookPartView>> ViewsAsync(ICurrentActor actor, PlaybookRecord playbook);

    // A row's parts at a glance, by playbook id.
    Task<IReadOnlyDictionary<string, PlaybookPartsSummary>> SummariesAsync(ICurrentActor actor, IReadOnlyCollection<string> playbookIds);

    // Writes the list inside the store's transaction, after the field checks. A null list keeps the parts. Returns the pages
    // it made public (makePagesPublic, the owner's own pages only).
    Task<IReadOnlyList<PlaybookPageRef>> WriteAsync(ICurrentActor actor, PlaybookRecord playbook, IReadOnlyList<PlaybookPartWrite>? parts, bool makePagesPublic);

    // Duplicate: every part of one playbook, in order, on the actor's copy, with no name the actor isn't entitled to.
    Task CopyAsync(ICurrentActor actor, string fromId, string toId);
}
