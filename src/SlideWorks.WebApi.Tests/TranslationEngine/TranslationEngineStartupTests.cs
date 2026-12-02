using System.Net;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// A server with no Translation config (SW-943 K1, D19): it starts, with no models and no default, and every engine seam
// resolves. The stand-ins are pinned only by mounting, so the real implementations replace them without touching this.
[TestFixture]
public class TranslationEngineStartupTests : ApiTestFixture
{
    [Test]
    public async Task Catalogue_WhenNoModels_ShouldStart()
    {
        using var health = await Client.GetAsync("/health");

        health.StatusCode.ShouldBe(HttpStatusCode.OK);
        var catalogue = Factory.Services.GetRequiredService<TranslationModelCatalogue>();
        catalogue.Models.ShouldBeEmpty();
        catalogue.DefaultModel.ShouldBeNull();
    }

    [Test]
    public void Seams_WhenAppStarts_ShouldResolveEveryInterface()
    {
        using var scope = Factory.Services.CreateScope();
        var services = scope.ServiceProvider;

        services.GetRequiredService<ITranslator>().ShouldNotBeNull();
        services.GetRequiredService<ILanguageDetector>().ShouldNotBeNull();
        services.GetRequiredService<IModelCaller>().ShouldNotBeNull();
        services.GetRequiredService<IEngineSettings>().ShouldNotBeNull();
        services.GetRequiredService<ITranslationMetrics>().ShouldNotBeNull();
        services.GetRequiredService<IModelHealth>().ShouldNotBeNull();
        services.GetRequiredService<IHttpClientFactory>().CreateClient(TranslationHttp.CLIENT_NAME).Timeout.ShouldBe(Timeout.InfiniteTimeSpan);
    }
}
