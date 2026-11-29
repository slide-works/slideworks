namespace SlideWorks.WebApi.Features.TranslationEngine;

// The admin's choices, read for every call (SW-943 K5): the default model and the live pair overrides. A write is
// visible to the next CurrentAsync, so a change applies to the next sentence. Only Features/TranslationEngine/ may
// inject it (TranslationEngineSeamGuardTests).
public interface IEngineSettings
{
    Task<EngineSettingsSnapshot> CurrentAsync(CancellationToken cancellationToken);
}
