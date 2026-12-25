namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// A deck's share card; a null deck is the generic card.
public sealed record CardWork(string? DeckId) : DrawWork(DrawLane.Other);
