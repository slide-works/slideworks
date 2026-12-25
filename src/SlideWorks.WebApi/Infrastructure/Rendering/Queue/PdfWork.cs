namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// A deck's PDF.
public sealed record PdfWork(string DeckId) : DrawWork(DrawLane.Other);
