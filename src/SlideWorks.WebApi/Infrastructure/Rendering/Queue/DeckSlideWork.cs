namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// One slide of a deck; a null language is the primary.
public sealed record DeckSlideWork(string DeckId, int Slide, string? Language) : DrawWork(DrawLane.Preview);
