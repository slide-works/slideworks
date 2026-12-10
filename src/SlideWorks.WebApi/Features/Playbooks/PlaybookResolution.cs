using SlideWorks.WebApi.Features.Playbooks.Views;

namespace SlideWorks.WebApi.Features.Playbooks;

// What ResolveAsync found for an id or short name (D17): exactly one of Playbook (one match) or Candidates (a short name
// matching more than one playbook, such as the caller's own and a shared one, which the agent puts to the person).
public sealed record PlaybookResolution(PlaybookEditorView? Playbook, IReadOnlyList<PlaybookRowView>? Candidates);
