using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Pages;

namespace SlideWorks.WebApi.Features.Sharing.Views;

// The PUT body of a playbook's or page's sharing. A null Everyone or Teams keeps what is there. MakePagesPublic is for
// playbooks and Confirm for pages.
public sealed record ItemSharingUpdate(
    [property: JsonRequired] Visibility Level,
    DeckViewerAccess? Everyone,
    [property: JsonRequired] IReadOnlyList<SharingPersonUpdate> People,
    IReadOnlyList<SharingTeamUpdate>? Teams,
    bool MakePagesPublic = false,
    bool Confirm = false);
