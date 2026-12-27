namespace SlideWorks.WebApi.Features.Decks.Views;

// A deck inside a parent, on the parent's deck page (C8). Mine is false for another person's deck.
public sealed record DeckInsideRow(string Id, string Title, bool Mine);
