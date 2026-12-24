namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

public static class DrawLimits
{
    // How long one tool call may draw: 50 seconds, because many MCP clients give up at 60.
    public static readonly TimeSpan CALL = TimeSpan.FromSeconds(50);

    // This many rows waiting in the Preview lane and the next one is refused.
    public const int WAITING_MAX = 20;

    // A row whose hold ran out is claimed again only while it has had fewer attempts than this.
    public const int ATTEMPTS_MAX = 2;
}
