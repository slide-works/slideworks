using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The stand-in IEngineSettings: the configured Translation:DefaultModel and no overrides.
// TODO: replace with the settings read from the TranslationEngineSettings and TranslationPairOverrides rows.
[RegisterSingleton(For = typeof(IEngineSettings))]
public sealed class ConfigDefaultEngineSettings(TranslationModelCatalogue catalogue) : IEngineSettings
{
    public Task<EngineSettingsSnapshot> CurrentAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new EngineSettingsSnapshot(catalogue.DefaultModel, []));
}
