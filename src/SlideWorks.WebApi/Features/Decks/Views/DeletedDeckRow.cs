namespace SlideWorks.WebApi.Features.Decks.Views;

// DecksInside is the titles that come back with the deck, newest first (C6).
public sealed record DeletedDeckRow(string Id, string Title, string DeletedLabel, IReadOnlyList<string> DecksInside);
