namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// A file on a slide, as get_deck names it.
public sealed record DeckSlideFile(string File, string Name);
