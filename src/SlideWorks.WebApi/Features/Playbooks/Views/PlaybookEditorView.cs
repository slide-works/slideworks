using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.Pages;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET and PUT /api/playbooks/{id}, and POST create and duplicate (src/contracts/screens/playbook-editor.json). Revision
// guards writes and is not a version (D5). LastEdit is pre-worded, such as "2 min ago, Claude via MCP". Owner is a display
// name, null on the caller's own. Parts is never empty: a playbook with no rows answers its own text. Url is the editor's address.
public sealed record PlaybookEditorView(
    string Id,
    string Name,
    string ShortName,
    string Purpose,
    PlaybookTemplateView? Template,
    string Prompt,
    IReadOnlyList<PlaybookInput> Inputs,
    long Revision,
    bool CanEdit,
    string? Owner,
    Visibility Visibility,
    IReadOnlyList<PlaybookPartView> Parts,
    string Created,
    string LastEdit,
    string Url,
    string Source,
    bool IsOwner,
    bool EveryoneCanEdit,
    string? Through,
    SharingCounts? Shared);
