using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// One translation call for metrics (SW-943 K6). ModelId is null when no model was chosen. LatencyMs includes the slot
// wait. No text, ever (D18).
public sealed record TranslationCallRecord(
    string? ModelId,
    string From,
    string To,
    TranslationOutcome Outcome,
    TranslationSource Source,
    int LatencyMs,
    int TokensIn,
    int TokensOut);
