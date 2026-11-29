using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// Every admin write answers the refreshed view (SW-943 K9): its 200 body has the shape of admin-translations.json.
// Only value kinds are checked, never the view's values.
[TestFixture]
public class AdminTranslationWriteShapeTests : TranslationSettingsFixture
{
    // The default model lists the whole catalogue, so defaultMissing is empty like the sample's (an empty sample array can't
    // check the items of a non-empty answer).
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig.Where(entry => !entry.Key.StartsWith("Translation:Models:0:Languages:", StringComparison.Ordinal)).ToDictionary();
            foreach (var (language, index) in LanguageCatalogue.All.Select((language, index) => (language, index)))
            {
                config[$"Translation:Models:0:Languages:{index}"] = language.Code;
            }
            return config;
        }
    }

    [Test]
    public async Task Writes_WhenAdmin_ShouldReturnViewShape()
    {
        var responses = new[]
        {
            await PutDefaultAsync(TranslationTestModels.HY),
            await PostPairAsync("en", "th", TranslationTestModels.HY),
            await PutPairAsync("th", "en", TranslationTestModels.GEMMA),
            await DeletePairAsync("en", "th"),
        };

        foreach (var response in responses)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK);
            var view = await response.Content.ReadFromJsonAsync<JsonElement>();
            JsonShape.AssertMatches(view, "admin-translations.json", ScreenShapes.AdminTranslations);
        }
    }
}
