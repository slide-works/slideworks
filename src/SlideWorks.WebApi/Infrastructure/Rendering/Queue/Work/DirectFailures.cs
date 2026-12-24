namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// What PlaywrightRenderEngine says and how long it takes, where a queued drawing must say and take the same.
internal static class DirectFailures
{
    public const string MEASURE_TIMED_OUT = "Measuring the font timed out";
    public const int PDF_TIMEOUT_FACTOR = 3;

    public static readonly TimeSpan MEASURE_TIMEOUT = TimeSpan.FromSeconds(15);

    public static string TimedOut(DrawWork work) => work is FontWork ? MEASURE_TIMED_OUT : PlaywrightRenderEngine.TIMED_OUT;
}
