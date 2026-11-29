using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// TODO: replaced by the real view builder over the model catalogue, engine settings, health and metrics; until then
// every GET answers the admin-translations.json sample.
[RegisterPerRequest(For = typeof(IAdminTranslationViews))]
public class AdminTranslationViewsStub : IAdminTranslationViews
{
    public Task<AdminTranslationsView> BuildAsync(CancellationToken cancellationToken)
        => Task.FromResult(TranslationEngineSamples.Read<AdminTranslationsView>(TranslationEngineSamples.VIEW));
}
