using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The admin's choices at one moment (SW-943 K5): the default model id, null when none is set, and the live overrides.
public sealed record EngineSettingsSnapshot(string? DefaultModelId, IReadOnlyList<PairOverride> Overrides);
