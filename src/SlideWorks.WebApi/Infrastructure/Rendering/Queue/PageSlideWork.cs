namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// One slide of one run of a page preview.
public sealed record PageSlideWork(string PreviewId, int Run, int Number) : DrawWork(DrawLane.Preview);
