using SlideWorks.WebApi.Features.Playbooks.Views;

using SlideWorks.WebApi.Features.Pages.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// What PlaybookBrief.From writes the brief from: the playbook as the reader sees it (its owner name, its template view and
// whether they can use it all come with the view), Source, "yours", "shared" or "public", and the parts resolved for the reader,
// which PromptJoin turns into the prompt.
public sealed record PlaybookBriefInput(PlaybookEditorView Playbook, string Source, IReadOnlyList<ResolvedPart> Parts)
{
    // The folders of the parts' files, by page id. Empty when no part brings a file.
    public IReadOnlyDictionary<string, PageFolder> Files { get; init; } = new Dictionary<string, PageFolder>();
}
