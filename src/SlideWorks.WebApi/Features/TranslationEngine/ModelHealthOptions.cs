namespace SlideWorks.WebApi.Features.TranslationEngine;

// How the health poller checks the models (SW-943 K7): every Interval, with Timeout for one GET {Endpoint}/health.
public static class ModelHealthOptions
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(2);
}
