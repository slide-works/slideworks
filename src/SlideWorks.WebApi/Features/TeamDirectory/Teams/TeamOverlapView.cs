namespace SlideWorks.WebApi.Features.TeamDirectory.Teams;

// The answer of POST /api/teams/overlap: one entry for each email that is on one of the teams asked about.
public sealed record TeamOverlapView(IReadOnlyList<TeamOverlapPair> Overlap);
