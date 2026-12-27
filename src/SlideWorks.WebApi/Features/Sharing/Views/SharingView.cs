using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Features.Sharing.Views;

// GET and PUT /api/decks/{id}/sharing: the sharing dialog (src/contracts/screens/sharing.json). Level goes on the wire as
// "private", "link" or "named" (every enum is camelCase on the wire), and Link is the absolute share link from
// IPublicUrls. Viewers lists every named email; People adds each one's name, avatar and access (C4).
// DecksInside counts the live decks inside; Inside is set when the deck's parent opens it to anyone (C7).
public sealed record SharingView(
    DeckSharing Level,
    IReadOnlyList<string> Viewers,
    string Link,
    SharingLastChange? LastChange,
    SharingOwnerView Owner,
    IReadOnlyList<SharingPersonView> People,
    IReadOnlyList<SharingTeamView> Teams,
    DirectoryView? Directory,
    int DecksInside,
    SharingInsideView? Inside);
