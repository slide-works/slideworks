namespace SlideWorks.WebApi.Features.TeamDirectory.Views;

// GET /api/teams/{id}/people (src/contracts/screens/team-people.json). People holds the first 500 of Total.
public sealed record TeamPeopleView(string Id, string Name, int Total, IReadOnlyList<TeamPersonView> People);
