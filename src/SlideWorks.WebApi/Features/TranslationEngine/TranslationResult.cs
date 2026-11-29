using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// What one TranslateAsync came to (SW-943 K2). Text is null unless Outcome is Translated. ModelId is the model called,
// or for a None route the model K4 names (null for NoModel). Via is how the pair reached it. LatencyMs includes
// SlotWaitMs, the wait for a free slot (0 when no model was called). From is the source language used: the request's,
// or the detected one when DetectFrom was set (D21).
public sealed record TranslationResult(
    TranslationOutcome Outcome,
    string? Text,
    string? ModelId,
    RouteKind Via,
    int LatencyMs,
    int TokensIn,
    int TokensOut,
    bool GlossarySent,
    int SlotWaitMs,
    string From);
