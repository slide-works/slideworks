namespace SlideWorks.WebApi.Features.TeamDirectory.Teams;

// One email on one team. Team is the team's id; Email is as ViewerEmails.Normalize writes it.
public sealed record TeamOverlapPair(string Team, string Email);
