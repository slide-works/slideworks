using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// One configured model on /admin/translations. Glossary is true for HyMt2 and OpenRouter. HealthLabel is worded by the server: "Not
// checked yet", "Reachable" or "Unreachable for {n} min". Calls, P50Ms and P95Ms cover live calls in the last hour.
// TimeoutMs is the model's config value, which Try it uses to word a timeout.
public sealed record AdminModelCard(
    string Id,
    string DisplayName,
    ModelAdapter Adapter,
    IReadOnlyList<string> Languages,
    bool Glossary,
    ModelHealthState Health,
    string HealthLabel,
    int Calls,
    int? P50Ms,
    int? P95Ms,
    int SlotsBusy,
    int Slots,
    int TimeoutMs,
    string Endpoint,
    string? Licence);
