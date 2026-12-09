using SlideWorks.WebApi.Features.Decks;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET and PUT /api/playbooks/{id}, and POST create and duplicate (src/contracts/screens/playbook-editor.json). Revision
// guards writes and is not a version (D5). LastEdit is pre-worded, such as "2 min ago, Claude via MCP". Owner is a display
// name, null on the caller's own. Url is the editor's address.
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
    DeckSharing Sharing,
    int SharedWith,
    string Created,
    string LastEdit,
    string Url);
