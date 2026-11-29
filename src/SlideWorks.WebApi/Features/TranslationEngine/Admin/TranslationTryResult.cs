using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// POST /api/admin/translations/try (src/contracts/screens/admin-translations-try.json). Text is null unless the outcome
// is Translated. Ms is the call's latency including the slot wait; SlotWaitMs is the slot wait alone. Via is Forced when
// the admin picked the model.
public sealed record TranslationTryResult(
    TranslationOutcome Outcome,
    string? Text,
    string? ModelId,
    RouteKind Via,
    int Ms,
    int TokensIn,
    int TokensOut,
    bool GlossarySent,
    int SlotWaitMs);
