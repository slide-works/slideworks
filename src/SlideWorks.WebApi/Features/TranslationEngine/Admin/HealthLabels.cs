using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// The health words on a model card (K9, K11): "Not checked yet", "Reachable" or "Unreachable for {n} min", with n the
// whole minutes since DownSince on the app's clock, rounded down and at least 1.
public static class HealthLabels
{
    public static string For(ModelHealthStatus status, TimeProvider time) => status.State switch
    {
        ModelHealthState.Up => "Reachable",
        ModelHealthState.Down => $"Unreachable for {Math.Max(1, (int)(time.GetUtcNow() - (status.DownSince ?? time.GetUtcNow())).TotalMinutes)} min",
        _ => "Not checked yet",
    };
}
