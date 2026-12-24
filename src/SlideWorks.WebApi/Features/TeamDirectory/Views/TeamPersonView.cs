namespace SlideWorks.WebApi.Features.TeamDirectory.Views;

// Someone on a team. Name comes from their account, and is null until they have one.
public sealed record TeamPersonView(string Email, string? Name);
