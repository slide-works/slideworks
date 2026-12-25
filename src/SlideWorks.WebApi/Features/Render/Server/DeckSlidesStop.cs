namespace SlideWorks.WebApi.Features.Render.Server;

// Why the drawing stopped before every slide was tried.
public enum DeckSlidesStop
{
    None,
    OutOfTime,
    Busy,
    Unavailable,
}
