using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.LiveSpeech.Corrections;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech.Corrections;

// C3 through GET and PUT /api/decks/{id}/corrections and IDeckCorrections: the owner's ordered list, refused before any write,
// one activity line per successful PUT, suggestions from the slides, and the live reader seeing a PUT at once.
[TestFixture]
[CancelAfter(60000)]
public class DeckCorrectionsTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenDeckHasNone_ShouldReturnEmptyListAndMax()
    {
        var deck = await CreateDeckAsync();

        var body = await GetAsync(deck);

        body.GetProperty("corrections").GetArrayLength().ShouldBe(0);
        body.GetProperty("suggestions").GetArrayLength().ShouldBe(0);
        body.GetProperty("max").GetInt32().ShouldBe(100);
    }

    [Test]
    public async Task Put_WhenOwner_ShouldReplaceTheListInOrderAndGetShouldReturnIt()
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("post gress", "Postgres"), ("cube control", "kubectl")));

        using var response = await PutAsync(deck, Pairs(("zed", "Z"), ("alpha", "A"), ("mid", "M")));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var expected = """[{"heard":"zed","meant":"Z"},{"heard":"alpha","meant":"A"},{"heard":"mid","meant":"M"}]""";
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("corrections").GetRawText().ShouldBe(expected);
        (await GetAsync(deck)).GetProperty("corrections").GetRawText().ShouldBe(expected);
    }

    [Test]
    public async Task Put_WhenSidesHaveSpaces_ShouldStoreThemTrimmed()
    {
        var deck = await CreateDeckAsync();

        await PutAsync(deck, Pairs(("  cube control ", " kubectl  ")));

        (await GetAsync(deck)).GetProperty("corrections").GetRawText().ShouldBe("""[{"heard":"cube control","meant":"kubectl"}]""");
    }

    [Test]
    public async Task Put_WhenEmptyList_ShouldClearTheDecksCorrections()
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("a", "A")));

        using var response = await PutAsync(deck, """{ "corrections": [] }""");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await GetAsync(deck)).GetProperty("corrections").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Put_WhenOneHundredPairs_ShouldAccept()
    {
        var deck = await CreateDeckAsync();

        using var response = await PutAsync(deck, ManyPairs(100));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await GetAsync(deck)).GetProperty("corrections").GetArrayLength().ShouldBe(100);
    }

    [Test]
    public async Task Put_WhenMoreThan100Pairs_ShouldRefuseAndChangeNothing()
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("keep", "Kept")));

        using var response = await PutAsync(deck, ManyPairs(101));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadRefusalAsync(response)).GetProperty("error").GetString().ShouldBe("too_many_corrections");
        await ShouldBeUnchangedAsync(deck);
    }

    [TestCase("""{ "corrections": [{ "heard": "  ", "meant": "x" }] }""")]
    [TestCase("""{ "corrections": [{ "heard": "x", "meant": "" }] }""")]
    [TestCase("""{ "corrections": [{ "heard": "x" }] }""")]
    [TestCase("""{ "corrections": [{ "heard": null, "meant": "x" }] }""")]
    [TestCase("""{ "corrections": [null] }""")]
    public async Task Put_WhenASideIsEmptyAfterTrim_ShouldRefuseAndChangeNothing(string body)
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("keep", "Kept")));

        using var response = await PutAsync(deck, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadRefusalAsync(response)).GetProperty("error").GetString().ShouldBe("correction_empty");
        await ShouldBeUnchangedAsync(deck);
    }

    [TestCase(80, 1, HttpStatusCode.OK)]
    [TestCase(81, 1, HttpStatusCode.BadRequest)]
    [TestCase(1, 81, HttpStatusCode.BadRequest)]
    public async Task Put_WhenASideIsOverEightyElements_ShouldRefuseOnlyAbove(int heardLength, int meantLength, HttpStatusCode expected)
    {
        var deck = await CreateDeckAsync();

        using var response = await PutAsync(deck, Pairs((new string('h', heardLength), new string('m', meantLength))));

        response.StatusCode.ShouldBe(expected);
        if (expected == HttpStatusCode.BadRequest)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadRefusalAsync(response)).GetProperty("error").GetString().ShouldBe("correction_too_long");
        }
    }

    [Test]
    public async Task Put_WhenThaiSideIs80TextElementsButMoreUnits_ShouldAccept()
    {
        var deck = await CreateDeckAsync();
        var thai = string.Concat(Enumerable.Repeat("ก้", 80));

        using var response = await PutAsync(deck, Pairs((thai, "ok")));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Put_WhenHeardRepeatsIgnoringCase_ShouldRefuseAndChangeNothing()
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("keep", "Kept")));

        using var response = await PutAsync(deck, Pairs(("Cube Control", "kubectl"), ("cube control", "other")));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadRefusalAsync(response)).GetProperty("error").GetString().ShouldBe("duplicate_heard");
        await ShouldBeUnchangedAsync(deck);
    }

    [TestCase("""{ }""")]
    [TestCase("""{ "corrections": null }""")]
    [TestCase("null")]
    public async Task Put_WhenListMissingOrNull_ShouldRefuseAsCorrectionsMissing(string body)
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("keep", "Kept")));

        using var response = await PutAsync(deck, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ReadRefusalAsync(response)).GetProperty("error").GetString().ShouldBe("corrections_missing");
        await ShouldBeUnchangedAsync(deck);
    }

    [Test]
    public async Task Put_WhenNotTheOwner_ShouldAnswer404AndChangeNothing()
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("keep", "Kept")));
        using var alex = ClientFor(TestUser.Alex);

        using var put = await alex.PutAsJsonAsync($"/api/decks/{deck}/corrections", new { corrections = new[] { new { heard = "x", meant = "y" } } });
        using var get = await alex.GetAsync($"/api/decks/{deck}/corrections");

        put.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        get.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        await ShouldBeUnchangedAsync(deck);
    }

    [Test]
    public async Task GetAndPut_WhenDeviceBearerOfTheOwner_ShouldBeAllowed()
    {
        var deck = await CreateDeckAsync();
        var (_, secret) = await new DeviceSessionRowSeed(Factory.Services).CreateAsync(TestUser.Sam);
        using var phone = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        phone.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);

        using var put = await phone.PutAsync($"/api/decks/{deck}/corrections", Json(Pairs(("a", "A"))));
        using var get = await phone.GetAsync($"/api/decks/{deck}/corrections");

        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await get.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("corrections").GetRawText().ShouldBe("""[{"heard":"a","meant":"A"}]""");
    }

    [Test]
    public async Task Put_WhenAccepted_ShouldWriteOneActivityLine()
    {
        var deck = await CreateDeckAsync();

        await PutAsync(deck, Pairs(("a", "A")));

        var entries = await DeckSeed.ActivityAsync(Client, deck);
        entries.Count(e => e.GetProperty("summary").GetString() == "changed the subtitle corrections").ShouldBe(1);
    }

    [Test]
    public async Task Put_WhenRefused_ShouldWriteNoActivityLine()
    {
        var deck = await CreateDeckAsync();

        await PutAsync(deck, Pairs(("a", "A"), ("A", "B")));

        var entries = await DeckSeed.ActivityAsync(Client, deck);
        entries.Count(e => e.GetProperty("summary").GetString() == "changed the subtitle corrections").ShouldBe(0);
    }

    [Test]
    public async Task Get_WhenSlidesHaveTechnicalTerms_ShouldSuggestThemInSlideOrderWithoutPlainWordsOrDuplicates()
    {
        var deck = await CreateDeckAsync();
        await AddBulletsAsync(deck, "Use `kubectl apply` with useState", ["Plain words only here.", "Open docker-compose.yml then api/v2", "Run on k8s and k8s"]);
        await AddBulletsAsync(deck, "Second slide", ["Read PostgresQL_notes today.", "Not 3.5 or 1/2 or e.g. this"]);

        var body = await GetAsync(deck);

        body.GetProperty("suggestions").EnumerateArray().Select(s => s.GetString()).ShouldBe(
            ["kubectl apply", "useState", "docker-compose.yml", "api/v2", "k8s", "PostgresQL_notes", "e.g"]);
    }

    [Test]
    public async Task Get_WhenATermIsAlreadyAMeant_ShouldLeaveItOutOfSuggestions()
    {
        var deck = await CreateDeckAsync();
        await AddBulletsAsync(deck, "Use useState and api/v2", ["x"]);
        await PutAsync(deck, Pairs(("use state", "useState")));

        var body = await GetAsync(deck);

        body.GetProperty("suggestions").EnumerateArray().Select(s => s.GetString()).ShouldBe(["api/v2"]);
    }

    [Test]
    public async Task Get_WhenMoreThan30Terms_ShouldCapSuggestionsAt30InOrder()
    {
        var deck = await CreateDeckAsync();
        for (var slide = 0; slide < 5; slide++)
        {
            await AddBulletsAsync(deck, "Topics", [.. Enumerable.Range(0, 8).Select(i => $"tool_{slide * 8 + i}")]);
        }

        var body = await GetAsync(deck);

        var suggestions = body.GetProperty("suggestions").EnumerateArray().Select(s => s.GetString()).ToList();
        suggestions.Count.ShouldBe(30);
        suggestions[0].ShouldBe("tool_0");
        suggestions[29].ShouldBe("tool_29");
    }

    [Test]
    public async Task ForDeckAsync_WhenPutHappened_ShouldSeeItAtOnceEvenAfterACachedRead()
    {
        var deck = await CreateDeckAsync();
        var live = Factory.Services.GetRequiredService<IDeckCorrections>();
        (await live.ForDeckAsync(deck, CancellationToken.None)).ShouldBeEmpty();

        await PutAsync(deck, Pairs(("cube control", "kubectl"), ("post gress", "Postgres")));

        var list = await live.ForDeckAsync(deck, CancellationToken.None);
        list.Select(c => (c.Heard, c.Meant)).ShouldBe([("cube control", "kubectl"), ("post gress", "Postgres")]);
    }

    [Test]
    public async Task ForDeckAsync_WhenUnknownDeck_ShouldGiveAnEmptyList()
    {
        var live = Factory.Services.GetRequiredService<IDeckCorrections>();

        (await live.ForDeckAsync("noSuchDeck01", CancellationToken.None)).ShouldBeEmpty();
    }

    [Test]
    public async Task ForDeckAsync_WhenCachedAndLessThan30SecondsPass_ShouldNotReadAgain()
    {
        var deck = await CreateDeckAsync();
        await PutAsync(deck, Pairs(("a", "A")));
        var live = Factory.Services.GetRequiredService<IDeckCorrections>();
        var first = await live.ForDeckAsync(deck, CancellationToken.None);

        Clock.Advance(TimeSpan.FromSeconds(29));
        var second = await live.ForDeckAsync(deck, CancellationToken.None);
        Clock.Advance(TimeSpan.FromSeconds(2));
        var third = await live.ForDeckAsync(deck, CancellationToken.None);

        second.ShouldBeSameAs(first);
        third.ShouldNotBeSameAs(first);
        third.Select(c => c.Heard).ShouldBe(["a"]);
    }

    // Pair test, server half: the view and the duplicate_heard refusal are the ones in src/contracts/screens/deck-corrections.json.
    [Test]
    public async Task Contract_WhenSampleRequestIsPut_ShouldAnswerTheSampleViewAndTheSampleRefusal()
    {
        var sample = JsonSerializer.Deserialize<JsonElement>(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "deck-corrections.json")));
        var deck = await CreateDeckAsync();
        await AddBulletsAsync(deck, "Use useState", ["docker-compose.yml and api/v2"]);
        var view = sample.GetProperty("view");

        using var put = await PutAsync(deck, view.GetRawText());
        var body = await put.Content.ReadFromJsonAsync<JsonElement>();

        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(body, view, "deck-corrections.json view", new JsonShapeOptions());
        JsonSerializer.Serialize(body.GetProperty("corrections")).ShouldBe(JsonSerializer.Serialize(view.GetProperty("corrections")));
        body.GetProperty("max").GetInt32().ShouldBe(view.GetProperty("max").GetInt32());
        body.GetProperty("suggestions").EnumerateArray().Select(s => s.GetString()).ShouldBe(["useState", "docker-compose.yml", "api/v2"]);

        using var refused = await PutAsync(deck, Pairs(("cube control", "kubectl"), ("cube control", "kube")));
        var refusal = await refused.Content.ReadFromJsonAsync<JsonElement>();
        var duplicate = sample.GetProperty("duplicateHeard");
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        refusal.GetProperty("error").GetString().ShouldBe(duplicate.GetProperty("error").GetString());
        refusal.GetProperty("message").GetString().ShouldBe(duplicate.GetProperty("message").GetString());
    }

    private static string Pairs(params (string Heard, string Meant)[] pairs)
        => JsonSerializer.Serialize(new { corrections = pairs.Select(p => new { heard = p.Heard, meant = p.Meant }) });

    private static string ManyPairs(int count) => Pairs([.. Enumerable.Range(0, count).Select(i => ($"heard {i}", $"meant {i}"))]);

    private static StringContent Json(string body) => new(body, System.Text.Encoding.UTF8, "application/json");

    private Task<HttpResponseMessage> PutAsync(string deck, string body) => Client.PutAsync($"/api/decks/{deck}/corrections", Json(body));

    private async Task<JsonElement> GetAsync(string deck)
    {
        using var response = await Client.GetAsync($"/api/decks/{deck}/corrections");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    // The refusal body: exactly { error, message }, never ASP.NET's ProblemDetails.
    private static async Task<JsonElement> ReadRefusalAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.EnumerateObject().Select(p => p.Name).Order().ToList().ShouldBe(["error", "message"]);
        return body;
    }

    private async Task ShouldBeUnchangedAsync(string deck)
    {
        (await GetAsync(deck)).GetProperty("corrections").GetRawText().ShouldBe("""[{"heard":"keep","meant":"Kept"}]""");
        var entries = await DeckSeed.ActivityAsync(Client, deck);
        entries.Count(e => e.GetProperty("summary").GetString() == "changed the subtitle corrections").ShouldBe(1);
    }

    private async Task AddBulletsAsync(string deck, string headline, string[] items)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", JsonSerializer.Serialize(new { headline, items }));
    }

    private async Task<string> CreateDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await DeckSeed.CreateDeckAsync(agent);
    }
}
