namespace SlideWorks.WebApi.Features.Sharing.Sources;

// The best access a person is given on a deck by name, and the team's name when only that team gives as much.
public sealed record NamedGrant(DeckViewerAccess Access, string? Through);
