namespace SlideWorks.WebApi.Features.Previews.Mcp;

// Why a run stopped before every slide was drawn.
public enum PageSlidesStop
{
    None,
    OutOfTime,
    Busy,
    Unavailable,
}
