namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// Which exception a failed drawing was: RenderingFailedException, TimeoutException, RendererUnavailableException or
// InvalidDataException.
public enum DrawErrorKind
{
    Rendering,
    TimedOut,
    Unavailable,
    InvalidData,
}
