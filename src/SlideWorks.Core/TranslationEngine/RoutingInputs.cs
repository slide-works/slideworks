namespace SlideWorks.Core.TranslationEngine;

// Everything TranslationRouting.Resolve reads (SW-943 K4): the configured models, the admin's default model id, the live
// pair overrides and the ids the health check says are down. A model never polled is not in DownModelIds, so it counts
// as up.
public sealed record RoutingInputs(
    IReadOnlyList<RoutableModel> Models,
    string? DefaultModelId,
    IReadOnlyList<PairOverride> Overrides,
    IReadOnlySet<string> DownModelIds);
