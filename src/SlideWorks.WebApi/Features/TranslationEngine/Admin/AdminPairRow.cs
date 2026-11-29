using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// One live pair override (A < B by ordinal), with the flags the page words its warnings from and the model that
// translates the pair today. ChangedLabel is how long ago it changed; ChangedBy is the person's display name, or null
// when the row was seeded or the person is no longer found.
public sealed record AdminPairRow(
    string A,
    string B,
    string ModelId,
    bool ModelConfigured,
    bool ModelSupportsPair,
    bool ModelUp,
    bool SameAsDefault,
    string? EffectiveModelId,
    RouteKind EffectiveKind,
    string ChangedLabel,
    string? ChangedBy);
