namespace SlideWorks.WebApi.Features.TeamDirectory.Views;

// A team found by name (C7). People counts its live members.
public sealed record TeamRowView(string Id, string Name, int People);
