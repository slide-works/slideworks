using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using SlideWorks.WebApi.Features.Translations.Views;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// SW-886 K7: the Translations card's record against src/contracts/screens/translations.json. The record is built by hand
// with the sample's own values and serialised with the app's JSON options, so its JSON must equal the sample exactly.
[TestFixture]
public class TranslationsRecordShapeTests : ApiTestFixture
{
    private const string DECK_URL = "/d/7Kq2xYp9LmQa/ship-smaller";

    [Test]
    public void TranslationsView_ShouldMatchContract()
    {
        var example = Example("translations.json");
        var view = new TranslationsView(true, "en",
        [
            new TranslationLanguageView("th", "ไทย", "Thai", 24, 24, 0, 0, [], [], DECK_URL + "?language=th"),
            new TranslationLanguageView("ja", "日本語", "Japanese", 24, 23, 0, 1, [5], [], DECK_URL + "?language=ja"),
            new TranslationLanguageView("es", "Español", "Spanish", 24, 23, 1, 0, [], [3], DECK_URL + "?language=es"),
        ]);

        var json = JsonSerializer.SerializeToElement(view, Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions);

        JsonNode.DeepEquals(JsonNode.Parse(json.GetRawText()), JsonNode.Parse(example.GetRawText()))
            .ShouldBeTrue($"The record's JSON differs from the example.\nRecord:  {json.GetRawText()}\nExample: {example.GetRawText()}");
    }

    private static JsonElement Example(string file) =>
        JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));
}
