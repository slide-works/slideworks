using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// GET /api/decks/{id}/cover (deck-cover.json): the first slide the library draws, for anyone who may open the deck.
[TestFixture]
public class DeckCoverTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenOwner_ShouldReturnFirstSlideWithoutNotesOrDeepDives()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        await DeckSeed.AddSlideAsync(agent, deck, "quote", """{"quote":"Small batches beat big plans.","attribution":"Sam"}""", notes: "Say this slowly.");
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it on Friday.");
        var (isError, result) = await agent.CallToolAsync("add_slide", new
        {
            deck,
            layout = "quote",
            slots = new { quote = "Go deeper.", attribution = "Sam" },
            deep_dive = true,
        });
        isError.ShouldBeFalse(result.ToString());

        var (body, cover) = await GetCoverAsync(Client, deck);

        JsonShape.AssertMatches(cover, "deck-cover.json", ScreenShapes.DeckCover);
        cover.GetProperty("title").GetString().ShouldBe("Ship smaller");
        cover.GetProperty("total").GetInt32().ShouldBe(3);
        cover.GetProperty("slide").GetProperty("number").GetInt32().ShouldBe(1);
        cover.GetProperty("slide").GetProperty("slots").GetProperty("quote").GetString().ShouldBe("Small batches beat big plans.");
        cover.GetProperty("deepDives").GetArrayLength().ShouldBe(0);
        body.ShouldNotContain("Say this slowly.");
    }

    [Test]
    public async Task Get_WhenTheSlideAskedIsADivider_ShouldReturnItWithTheDeepDives()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        await DeckSeed.AddQuoteAsync(agent, deck, "One.");
        await DeckSeed.AddSlideAsync(agent, deck, "divider", """{"title":"Part one"}""");
        var (isError, result) = await agent.CallToolAsync("add_slide", new
        {
            deck,
            layout = "quote",
            slots = new { quote = "Go deeper.", attribution = "Sam" },
            deep_dive = true,
        });
        isError.ShouldBeFalse(result.ToString());

        var response = await Client.GetAsync($"/api/decks/{deck}/cover?slide=2");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var cover = await response.Content.ReadFromJsonAsync<JsonElement>();
        cover.GetProperty("total").GetInt32().ShouldBe(3);
        cover.GetProperty("slide").GetProperty("layout").GetString().ShouldBe("divider");
        cover.GetProperty("deepDives").EnumerateArray().Select(s => s.GetProperty("number").GetInt32()).ShouldBe([3]);
    }

    [TestCase("2", 2)]
    [TestCase("0", 1)]
    [TestCase("-1", 1)]
    [TestCase("9", 1)]
    public async Task Get_WhenASlideIsAsked_ShouldReturnItOrTheFirst(string asked, int expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        await DeckSeed.AddQuoteAsync(agent, deck, "One.");
        await DeckSeed.AddQuoteAsync(agent, deck, "Two.");

        var response = await Client.GetAsync($"/api/decks/{deck}/cover?slide={asked}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var cover = await response.Content.ReadFromJsonAsync<JsonElement>();
        cover.GetProperty("slide").GetProperty("number").GetInt32().ShouldBe(expected);
    }

    [Test]
    public async Task Get_WhenNoSlides_ShouldReturnNullSlide()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent, "Empty");

        var (_, cover) = await GetCoverAsync(Client, deck);

        cover.GetProperty("slide").ValueKind.ShouldBe(JsonValueKind.Null);
        cover.GetProperty("total").GetInt32().ShouldBe(0);
    }

    [TestCase("read")]
    [TestCase("write")]
    public async Task Get_WhenSharedWithYou_ShouldReturnFirstSlideWithoutNotes(string access)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent, "Shared");
        await DeckSeed.AddSlideAsync(agent, deck, "quote", """{"quote":"Hello.","attribution":"Sam"}""", notes: "Private note.");
        (await Client.PutAsJsonAsync($"/api/decks/{deck}/sharing", new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access } } }))
            .EnsureSuccessStatusCode();
        using var alex = ClientFor(TestUser.Alex);

        var (body, cover) = await GetCoverAsync(alex, deck);

        cover.GetProperty("slide").GetProperty("slots").GetProperty("quote").GetString().ShouldBe("Hello.");
        body.ShouldNotContain("Private note.");
    }

    [Test]
    public async Task Get_WhenNotAllowedOrUnknown_ShouldReturn404()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent, "Mine only");
        await DeckSeed.AddQuoteAsync(agent, deck, "Secret.");
        using var alex = ClientFor(TestUser.Alex);

        foreach (var id in new[] { deck, "NoSuchDeck00" })
        {
            var response = await alex.GetAsync($"/api/decks/{id}/cover");

            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("Deck not found");
        }
    }

    [Test]
    public async Task Get_WhenSignedOut_ShouldReturn401()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        var response = await anonymous.GetAsync("/api/decks/NoSuchDeck00/cover");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private static async Task<(string Body, JsonElement Cover)> GetCoverAsync(HttpClient client, string deck)
    {
        var response = await client.GetAsync($"/api/decks/{deck}/cover");
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var document = JsonDocument.Parse(body);
        return (body, document.RootElement.Clone());
    }
}
