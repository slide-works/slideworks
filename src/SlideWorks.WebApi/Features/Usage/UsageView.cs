namespace SlideWorks.WebApi.Features.Usage;

// What the web app needs to send its counts (GET /api/me's usage): the id they go under, which is the one the person's
// agents are counted under too, and where they go.
public sealed record UsageView(string Person, string Collector);
