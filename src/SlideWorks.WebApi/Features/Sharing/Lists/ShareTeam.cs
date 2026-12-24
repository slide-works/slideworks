namespace SlideWorks.WebApi.Features.Sharing.Lists;

// One team on a share list, as its grant row holds it. MembersWhenShared is how many were on the team when it was added.
public sealed record ShareTeam(string Id, DeckViewerAccess Access, int MembersWhenShared);
