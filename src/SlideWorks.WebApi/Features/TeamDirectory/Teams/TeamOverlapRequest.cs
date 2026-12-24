using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TeamDirectory.Teams;

// The POST /api/teams/overlap body: team ids and emails, up to 50 of each.
public sealed record TeamOverlapRequest(
    [property: JsonRequired] IReadOnlyList<string> Teams,
    [property: JsonRequired] IReadOnlyList<string> Emails);
