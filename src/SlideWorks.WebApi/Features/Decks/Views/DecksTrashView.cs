namespace SlideWorks.WebApi.Features.Decks.Views;

public sealed record DecksTrashView(IReadOnlyList<DeletedDeckRow> Decks);
