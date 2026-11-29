using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// Every admin write answers the refreshed view (SW-943 K9): its 200 body has the shape of admin-translations.json.
// Only value kinds are checked, never the view's values.
[TestFixture]
public class AdminTranslationWriteShapeTests : TranslationSettingsFixture
{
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
