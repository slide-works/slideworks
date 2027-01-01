namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// A live slide a file is linked to: its id, and its number on the deck page.
public sealed record DeckFileSlideView(Guid Id, int Number);
