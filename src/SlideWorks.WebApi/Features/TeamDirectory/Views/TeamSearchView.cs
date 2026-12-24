namespace SlideWorks.WebApi.Features.TeamDirectory.Views;

// GET /api/teams?query= (src/contracts/screens/team-search.json). Directory is null when none is set up.
public sealed record TeamSearchView(DirectoryView? Directory, IReadOnlyList<TeamRowView> Teams);
