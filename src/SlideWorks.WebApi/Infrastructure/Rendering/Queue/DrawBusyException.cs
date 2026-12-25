namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// Too many drawings already wait in the Preview lane.
public sealed class DrawBusyException() : Exception("Too many drawings are waiting.")
{
}
