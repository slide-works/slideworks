using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Admin;

// SW-943 K9: the real view has the shape of src/contracts/screens/admin-translations.json.
[TestFixture]
public class AdminTranslationViewShapeTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Ada;

    // The default model lists the whole catalogue, so defaultMissing is empty like the sample's.
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = TranslationTestModels.Config().Where(entry => !entry.Key.StartsWith("Translation:Models:0:Languages:", StringComparison.Ordinal)).ToDictionary();
            foreach (var (language, index) in LanguageCatalogue.All.Select((language, index) => (language, index)))
            {
                config[$"Translation:Models:0:Languages:{index}"] = language.Code;
            }
            return config;
        }
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeEngineSettings.AddTo(services);
        FakeModelHealth.AddTo(services);
        FakeTranslationMetrics.AddTo(services);
        FakeModelCaller.AddTo(services);
    };

    [Test]
    public async Task Get_WhenAdmin_ShouldMatchScreenShape()
    {
        Factory.Services.GetRequiredService<FakeEngineSettings>().Set(new EngineSettingsSnapshot(
            TranslationTestModels.HY,
            [new PairOverride("en", "th", TranslationTestModels.GEMMA, Clock.GetUtcNow(), null)]));
        Factory.Services.GetRequiredService<FakeTranslationMetrics>().SetLastHour(TranslationTestModels.HY, new ModelWindow(3, 700, 900));

        var view = await Client.GetFromJsonAsync<JsonElement>("/api/admin/translations");

        JsonShape.AssertMatches(view, "admin-translations.json", ScreenShapes.AdminTranslations);
        view.GetProperty("pairs").GetArrayLength().ShouldBe(1);
    }
}
