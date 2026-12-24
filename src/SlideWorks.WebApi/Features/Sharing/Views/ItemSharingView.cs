using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Features.Sharing.Views;

// GET and PUT /api/playbooks/{id}/sharing and /api/pages/{id}/sharing (src/contracts/screens/item-sharing.json). Everyone is
// "read" or "write", and null on a page. PrivatePages names the playbook owner's own pages in it that aren't Public.
public sealed record ItemSharingView(
    Visibility Level,
    string? Everyone,
    IReadOnlyList<SharingPersonView> People,
    IReadOnlyList<SharingTeamView> Teams,
    DirectoryView? Directory,
    SharingOwnerView Owner,
    string Link,
    string Server,
    IReadOnlyList<string> PrivatePages);
