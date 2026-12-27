using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// The one-line name a slide has in the deck page's list and in the remote's (C10).
[TestFixture]
public class SlideNameTests : ApiTestFixture
{
    [Test]
    public async Task DeckPage_WhenASlideIsAWordCloudOrOpenText_ShouldNameItByItsQuestion()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "word-cloud", """{ "question": "One word for our releases?" }""");
        await DeckSeed.AddSlideAsync(agent, deck, "open-text", """{ "question": "What would help most?" }""");

        var names = await NamesAsync($"/api/decks/{deck}");

        names.ShouldBe(["One word for our releases?", "What would help most?"]);
    }

    [Test]
    public async Task DeckPage_WhenAStatementHasLineBreaks_ShouldNameItOnOneLine()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "statement", """{ "statement": "Ship less.\nShip it\ntoday." }""");

        var names = await NamesAsync($"/api/decks/{deck}");

        names.ShouldBe(["Ship less. Ship it today."]);
    }

    [Test]
    public async Task DeckPage_WhenASlideIsTheJoinSlide_ShouldNameItJoin()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "join", """{ "kicker": "Scan me" }""");

        var names = await NamesAsync($"/api/decks/{deck}");

        names.ShouldBe(["Join"]);
    }

    [Test]
    public async Task PresenterView_WhenASlideIsAWordCloud_ShouldNameItTheSameWay()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "word-cloud", """{ "question": "One word for our releases?" }""");

        var names = await NamesAsync($"/api/decks/{deck}/presenter");

        names.ShouldBe(["One word for our releases?"]);
    }

    private async Task<IReadOnlyList<string?>> NamesAsync(string url)
    {
        var view = await Client.GetFromJsonAsync<JsonElement>(url);
        return view.GetProperty("slides").EnumerateArray().Select(slide => slide.GetProperty("headline").GetString()).ToList();
    }
}
