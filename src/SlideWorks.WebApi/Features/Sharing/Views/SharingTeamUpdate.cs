using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Sharing.Views;

// One entry of a PUT body's teams: a team id and its access. Both are required.
public sealed record SharingTeamUpdate(
    [property: JsonRequired] string Id,
    [property: JsonRequired] DeckViewerAccess Access);
