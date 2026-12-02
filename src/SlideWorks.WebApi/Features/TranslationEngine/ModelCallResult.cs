using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// What one model call came to (SW-943 K3). LatencyMs runs from the start of CallAsync to the result, so it includes
// SlotWaitMs, the slot wait alone; both are measured on TimeProvider. Text is null unless Outcome is Translated.
public sealed record ModelCallResult(
    TranslationOutcome Outcome,
    string? Text,
    int LatencyMs,
    int TokensIn,
    int TokensOut,
    bool GlossarySent,
    int SlotWaitMs);
