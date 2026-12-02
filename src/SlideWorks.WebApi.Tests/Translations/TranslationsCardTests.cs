using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Translations;

// SW-886 K7: the Translations card's view of a deck (GET) and its changes (PUT), on top of the real merge and coverage.
[TestFixture]
[CancelAfter(60000)]
public class TranslationsCardTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenALanguageHasMissingAndStaleLines_ShouldNameTheirSlides()
    {
        var deck = await SeedBulletsAsync(3);
        var seed = new TranslationRowSeed(Factory.Services);
        await seed.SettingsAsync(deck, true, "en", "th", "ja");
        await seed.LinesAsync(deck, 1, Lines("th", ("/headline", "H1th", "H1"), ("/items/0", "A1th", "A1"), ("/items/1", "B1th", "B1")));
        await seed.LinesAsync(deck, 2, Lines("th", ("/headline", "H2th", "H2"), ("/items/0", "A2th", "old"), ("/items/1", "B2th", "B2")));

        var view = await GetAsync(deck);

        var thai = view.GetProperty("languages")[0];
        thai.GetProperty("lines").GetInt32().ShouldBe(9);
        thai.GetProperty("current").GetInt32().ShouldBe(5);
        thai.GetProperty("stale").GetInt32().ShouldBe(1);
        thai.GetProperty("missing").GetInt32().ShouldBe(3);
        Numbers(thai, "staleSlides").ShouldBe([2]);
        Numbers(thai, "missingSlides").ShouldBe([3]);
        var japanese = view.GetProperty("languages")[1];
        Numbers(japanese, "missingSlides").ShouldBe([1, 2, 3]);
    }

    [Test]
    public async Task Get_WhenTranslationsAreOff_ShouldStillListTheStoredLanguagesWithCounts()
    {
        var deck = await SeedBulletsAsync(1);
        var seed = new TranslationRowSeed(Factory.Services);
        await seed.SettingsAsync(deck, false, "en", "th");
        await seed.LinesAsync(deck, 1, Lines("th", ("/headline", "H1th", "H1")));

        var view = await GetAsync(deck);

        view.GetProperty("enabled").GetBoolean().ShouldBeFalse();
        var thai = view.GetProperty("languages").EnumerateArray().ShouldHaveSingleItem();
        thai.GetProperty("code").GetString().ShouldBe("th");
        thai.GetProperty("current").GetInt32().ShouldBe(1);
        thai.GetProperty("missing").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task Get_WhenTheDeckHasNoSettings_ShouldAnswerOffEnglishAndNoLanguages()
    {
        var deck = await SeedBulletsAsync(1);

        var view = await GetAsync(deck);

        view.GetProperty("enabled").GetBoolean().ShouldBeFalse();
        view.GetProperty("primary").GetString().ShouldBe("en");
        view.GetProperty("languages").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Get_WhenALanguageIsOffered_ShouldLinkThePlayerInThatLanguage()
    {
        var deck = await SeedBulletsAsync(1);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");

        var link = (await GetAsync(deck)).GetProperty("languages")[0].GetProperty("previewUrl").GetString()!;

        link.ShouldStartWith("http");
        link.ShouldContain($"/d/{deck}/");
        link.ShouldEndWith("?language=th");
    }

    [Test]
    public async Task Put_WhenTurnedOnWithLanguages_ShouldReturnTheViewAndRecordActivityWithoutATool()
    {
        var deck = await SeedBulletsAsync(1);

        var response = await Client.PutAsJsonAsync($"/api/decks/{deck}/translations", new { enabled = true, languages = new[] { "th", "ja" } });

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, "translations.json", ScreenShapes.Translations);
        view.GetProperty("enabled").GetBoolean().ShouldBeTrue();
        view.GetProperty("languages").EnumerateArray().Select(l => l.GetProperty("code").GetString()).ShouldBe(["th", "ja"]);
        var entry = (await DeckSeed.ActivityAsync(Client, deck))[0];
        entry.GetProperty("summary").GetString().ShouldBe("turned translations on, with English as the primary language, with Thai and Japanese");
        entry.TryGetProperty("tool", out var tool).ShouldBeTrue();
        tool.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Put_WhenTheLanguageIsUnsupported_ShouldRefuseWithTheCommandsMessageAndChangeNothing()
    {
        var deck = await SeedBulletsAsync(1);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");
        var cardBefore = (await GetAsync(deck)).GetRawText();
        var revisionBefore = (await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}")).GetProperty("revision").GetInt64();
        var recorded = (await DeckSeed.ActivityAsync(Client, deck)).Count;

        var response = await Client.PutAsJsonAsync($"/api/decks/{deck}/translations", new { enabled = false, languages = new[] { "xx" } });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString()
            .ShouldBe($"xx is not a supported language; use one of: {string.Join(", ", LanguageCatalogue.All.Select(l => l.Code))}");
        (await GetAsync(deck)).GetRawText().ShouldBe(cardBefore);
        (await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}")).GetProperty("revision").GetInt64().ShouldBe(revisionBefore);
        (await DeckSeed.ActivityAsync(Client, deck)).Count.ShouldBe(recorded);
    }

    [Test]
    public async Task Put_WhenNothingIsGiven_ShouldRefuse()
    {
        var deck = await SeedBulletsAsync(1);

        var response = await Client.PutAsJsonAsync($"/api/decks/{deck}/translations", new { });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("give at least one of enabled, primary or languages");
    }

    [Test]
    public async Task Put_WhenALanguageIsRemoved_ShouldKeepItsLines()
    {
        var deck = await SeedBulletsAsync(1);
        var seed = new TranslationRowSeed(Factory.Services);
        await seed.SettingsAsync(deck, true, "en", "th");
        await seed.LinesAsync(deck, 1, Lines("th", ("/headline", "H1th", "H1")));

        var removed = await Client.PutAsJsonAsync($"/api/decks/{deck}/translations", new { languages = Array.Empty<string>() });
        var added = await Client.PutAsJsonAsync($"/api/decks/{deck}/translations", new { languages = new[] { "th" } });

        (await removed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("languages").GetArrayLength().ShouldBe(0);
        var thai = (await added.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("languages")[0];
        thai.GetProperty("current").GetInt32().ShouldBe(1);
        thai.GetProperty("missing").GetInt32().ShouldBe(2);
    }

    // Pair test (SW-633): a deck seeded as src/contracts/screens/translations.json answers its codes, counts and slide lists.
    [Test]
    public async Task Get_WhenSeededAsTheSample_ShouldEqualTheSample()
    {
        var deck = await SeedBulletsAsync(8);
        var seed = new TranslationRowSeed(Factory.Services);
        await seed.SettingsAsync(deck, true, "en", "th", "ja", "es");
        for (var slide = 1; slide <= 8; slide++)
        {
            var thai = Complete("th", slide, "H", "A", "B");
            var japanese = slide == 5 ? Lines("ja", ("/headline", "H5ja", "H5"), ("/items/0", "A5ja", "A5")) : Complete("ja", slide, "H", "A", "B");
            var spanish = slide == 3 ? Lines("es", ("/headline", "H3es", "H3"), ("/items/0", "A3es", "old"), ("/items/1", "B3es", "B3")) : Complete("es", slide, "H", "A", "B");
            await seed.LinesAsync(deck, slide, thai.Concat(japanese).Concat(spanish).ToDictionary(l => l.Key, l => l.Value));
        }
        using var sample = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "translations.json")));

        var view = await GetAsync(deck);

        JsonShape.AssertMatches(view, "translations.json", ScreenShapes.Translations);
        view.GetProperty("enabled").GetBoolean().ShouldBe(sample.RootElement.GetProperty("enabled").GetBoolean());
        view.GetProperty("primary").GetString().ShouldBe(sample.RootElement.GetProperty("primary").GetString());
        var actual = view.GetProperty("languages").EnumerateArray().ToList();
        var expected = sample.RootElement.GetProperty("languages").EnumerateArray().ToList();
        actual.Count.ShouldBe(expected.Count);
        for (var i = 0; i < expected.Count; i++)
        {
            foreach (var member in new[] { "code", "name", "englishName" })
            {
                actual[i].GetProperty(member).GetString().ShouldBe(expected[i].GetProperty(member).GetString());
            }
            foreach (var member in new[] { "lines", "current", "stale", "missing" })
            {
                actual[i].GetProperty(member).GetInt32().ShouldBe(expected[i].GetProperty(member).GetInt32());
            }
            Numbers(actual[i], "missingSlides").ShouldBe(Numbers(expected[i], "missingSlides"));
            Numbers(actual[i], "staleSlides").ShouldBe(Numbers(expected[i], "staleSlides"));
        }
    }

    private async Task<string> SeedBulletsAsync(int slides)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        for (var n = 1; n <= slides; n++)
        {
            await DeckSeed.AddSlideAsync(agent, deck, "bullets", $$"""{ "headline": "H{{n}}", "items": ["A{{n}}", "B{{n}}"] }""");
        }
        return deck;
    }

    private async Task<JsonElement> GetAsync(string deck)
    {
        var response = await Client.GetAsync($"/api/decks/{deck}/translations");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static int[] Numbers(JsonElement language, string member) => [.. language.GetProperty(member).EnumerateArray().Select(n => n.GetInt32())];

    private static Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>> Lines(string language, params (string Path, string Text, string From)[] lines)
        => new() { [language] = lines.ToDictionary(l => l.Path, l => (l.Text, l.From)) };

    private static Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>> Complete(string language, int slide, string headline, string first, string second)
        => Lines(language, ("/headline", $"{headline}{slide}{language}", $"{headline}{slide}"), ("/items/0", $"{first}{slide}{language}", $"{first}{slide}"), ("/items/1", $"{second}{slide}{language}", $"{second}{slide}"));
}
