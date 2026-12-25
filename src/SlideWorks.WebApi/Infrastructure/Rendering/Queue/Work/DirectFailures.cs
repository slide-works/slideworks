namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// What PlaywrightRenderEngine says when a drawing takes too long, for a queued one to say the same.
internal static class DirectFailures
{
    public static string TimedOut(DrawWork work) =>
        work is FontWork ? PlaywrightRenderEngine.MEASURE_TIMED_OUT : PlaywrightRenderEngine.TIMED_OUT;
}
