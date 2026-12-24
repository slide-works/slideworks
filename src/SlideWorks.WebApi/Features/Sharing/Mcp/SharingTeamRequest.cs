namespace SlideWorks.WebApi.Features.Sharing.Mcp;

// One entry of set_sharing's teams: a team by its name or "grp_" id, and "read", "write" or "remove".
public sealed record SharingTeamRequest(string Team, string Access);
