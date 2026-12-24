using SlideWorks.WebApi.Features.Sharing.Views;
namespace SlideWorks.WebApi.Features.Pages.Views;

// GET and PUT /api/pages/{id}, and POST create and duplicate (src/contracts/screens/page-editor.json). Revision guards
// writes and is not a version. Created and LastEdit are pre-worded, such as "2 min ago, Claude via MCP". Owner is a display
// name, null on the actor's own. Url is the page's address and Server the host of the public URL.
// Files are the page's files in order.
public sealed record PageEditorView(
    string Id,
    string Name,
    string ShortName,
    string Purpose,
    string Text,
    Visibility Visibility,
    long Revision,
    bool CanEdit,
    string? Owner,
    PageUsedIn UsedIn,
    string Created,
    string LastEdit,
    string Url,
    string Server,
    IReadOnlyList<PageFileView> Files,
    string Source,
    bool IsOwner,
    string? Through,
    SharingCounts? Shared);
