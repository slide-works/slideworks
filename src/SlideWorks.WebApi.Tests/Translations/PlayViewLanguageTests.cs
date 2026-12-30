using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Translations;

// SW-886 K8: GET /{lang}/api/play/{id} (C10) returns each slide's slots merged in that language through TranslationMerge.For. A
// stale line shows the primary text; a language the deck doesn't offer, or translations off, reads as the primary, with no error.
[TestFixture]
[CancelAfter(60000)]
public class PlayViewLanguageTests : ApiTestFixture
{
    private const string PLAN = """{ "headline": "Plan", "items": ["A", "B"] }""";

    [Test]
    public async Task Get_WhenLanguageIsOffered_ShouldReturnTheTranslatedSlots()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"), ("/items/0", "เอ", "A"));

        var play = await Client.GetFromJsonAsync<JsonElement>($"/th/api/play/{deck}");

        var slots = play.GetProperty("slides")[0].GetProperty("slots");
        slots.GetProperty("headline").GetString().ShouldBe("แผน");
        slots.GetProperty("items").EnumerateArray().Select(item => item.GetString()).ShouldBe(["เอ", "B"]);
    }

    [Test]
    public async Task Get_WhenALineIsStale_ShouldShowThePrimaryText()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผนเก่า", "Old plan"), ("/items/0", "เอ", "A"));

        var play = await Client.GetFromJsonAsync<JsonElement>($"/th/api/play/{deck}");

        var slots = play.GetProperty("slides")[0].GetProperty("slots");
        slots.GetProperty("headline").GetString().ShouldBe("Plan");
        slots.GetProperty("items")[0].GetString().ShouldBe("เอ");
    }

    [Test]
    public async Task Get_WhenLanguageIsNotOffered_ShouldReturnThePrimary()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));

        var response = await Client.GetAsync($"/ja/api/play/{deck}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var play = await response.Content.ReadFromJsonAsync<JsonElement>();
        play.GetProperty("slides")[0].GetProperty("slots").GetProperty("headline").GetString().ShouldBe("Plan");
    }

    [Test]
    public async Task Get_WhenTranslationsAreOff_ShouldReturnThePrimary()
    {
        var deck = await SeedAsync(enabled: false, ("/headline", "แผน", "Plan"));

        var response = await Client.GetAsync($"/th/api/play/{deck}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var play = await response.Content.ReadFromJsonAsync<JsonElement>();
        play.GetProperty("slides")[0].GetProperty("slots").GetProperty("headline").GetString().ShouldBe("Plan");
    }

    [Test]
    public async Task Get_WhenLanguageIsGiven_ShouldKeepThePlayShape()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));

        var play = await Client.GetFromJsonAsync<JsonElement>($"/th/api/play/{deck}");

        JsonShape.AssertMatches(play, "deck-play.json", ScreenShapes.DeckPlay);
        play.GetProperty("id").GetString().ShouldBe(deck);
        play.GetProperty("isOwner").GetBoolean().ShouldBeTrue();
        // SW-2070: the deck's own owner may always comment.
        play.GetProperty("canComment").GetBoolean().ShouldBeTrue();
        play.GetProperty("slides")[0].GetProperty("number").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task Get_WhenLanguageSegmentIsThai_ShouldReturnThaiSlots()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));

        var play = await Client.GetFromJsonAsync<JsonElement>($"/th/api/play/{deck}");

        play.GetProperty("slides")[0].GetProperty("slots").GetProperty("headline").GetString().ShouldBe("แผน");
    }

    [Test]
    public async Task Get_WhenSegmentIsZhHantLowerCase_ShouldReadTraditionalChinese()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th", "zh-Hant");
        await new TranslationRowSeed(Factory.Services).LinesAsync(deck, 1, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["zh-Hant"] = new Dictionary<string, (string Text, string From)> { ["/headline"] = ("計畫", "Plan") },
        });

        var play = await Client.GetFromJsonAsync<JsonElement>($"/zh-hant/api/play/{deck}");

        play.GetProperty("slides")[0].GetProperty("slots").GetProperty("headline").GetString().ShouldBe("計畫");
    }

    [Test]
    public async Task Get_WhenSegmentIsUnknown_ShouldBeNotFound()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));

        var response = await Client.GetAsync($"/xx/api/play/{deck}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenUnprefixed_ShouldReturnPrimary()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));

        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        play.GetProperty("slides")[0].GetProperty("slots").GetProperty("headline").GetString().ShouldBe("Plan");
    }

    [Test]
    public async Task Get_WhenQueryLanguageGiven_ShouldIgnoreIt()
    {
        var deck = await SeedAsync(enabled: true, ("/headline", "แผน", "Plan"));

        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}?language=th");

        play.GetProperty("slides")[0].GetProperty("slots").GetProperty("headline").GetString().ShouldBe("Plan");
    }

    // A deck the test client owns, one bullets slide, translations in Thai (on or off), and these Thai lines on slide 1.
    private async Task<string> SeedAsync(bool enabled, params (string Path, string Text, string From)[] thai)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", PLAN);
        var rows = new TranslationRowSeed(Factory.Services);
        await rows.SettingsAsync(deck, enabled, "en", "th");
        await rows.LinesAsync(deck, 1, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = thai.ToDictionary(line => line.Path, line => (line.Text, line.From)),
        });
        return deck;
    }
}
