using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// The health words on a model card (K9, K11, SW-1261 C5): "Not checked yet", "Reachable", or for a model that is down, a
// cause with "{n} min", n being the whole minutes since DownSince on the app's clock, rounded down and at least 1. A
// missing key has no duration.
public static class HealthLabels
{
    public static string For(ModelHealthStatus status, TimeProvider time) => status.State switch
    {
        ModelHealthState.Up => "Reachable",
        ModelHealthState.Down => Down(status, Minutes(status, time)),
        _ => "Not checked yet",
    };

    // What an admin can do about a model that is down, or null when there is nothing for them to do.
    public static string? HintFor(ModelHealthStatus status) => status.State != ModelHealthState.Down ? null : status.Cause switch
    {
        ModelDownCause.KeyRefused => $"Check {OpenRouter.OpenRouterSettings.ENV_NAME} on the server.",
        ModelDownCause.NoKey => $"Set {OpenRouter.OpenRouterSettings.ENV_NAME} on the server.",
        ModelDownCause.OutOfCredit => "Add credit, or raise this key's limit, on OpenRouter.",
        _ => null,
    };

    private static int Minutes(ModelHealthStatus status, TimeProvider time) =>
        Math.Max(1, (int)(time.GetUtcNow() - (status.DownSince ?? time.GetUtcNow())).TotalMinutes);

    private static string Down(ModelHealthStatus status, int minutes) => status.Cause switch
    {
        ModelDownCause.KeyRefused => $"OpenRouter refused the key for {minutes} min",
        ModelDownCause.OutOfCredit => $"Out of OpenRouter credit for {minutes} min",
        ModelDownCause.NoKey => "No OpenRouter key on the server",
        ModelDownCause.BadAnswer => $"OpenRouter's key check sent an answer SlideWorks couldn't read for {minutes} min",
        _ => $"Unreachable for {minutes} min",
    };
}
