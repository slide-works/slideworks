using SlideWorks.WebApi.Features.Playbooks.Views;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// What PlaybookBrief.From writes the brief from: the playbook as the reader sees it (its owner name, its template view and
// whether they can use it all come with the view) and Source, "yours" or "shared".
public sealed record PlaybookBriefInput(PlaybookEditorView Playbook, string Source);
