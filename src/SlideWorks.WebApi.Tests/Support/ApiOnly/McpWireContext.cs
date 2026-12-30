using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly;

// The state every wire case draws on, made through the public tools and routes only: a deck of five slides (1 quote,
// 2 poll, 3 word cloud, 4 open text, 5 Q&A) taken live by its owner, and, for the cases that name one, a draft template made
// on first use (a user may own 50 templates and every case seeds its own state, so making one per case ran out).
public sealed class McpWireContext
{
    public const int POLL_SLIDE = 2;
    public const int WORD_CLOUD_SLIDE = 3;
    public const int OPEN_TEXT_SLIDE = 4;

    private readonly McpTestClient _agent;
    private readonly WebApplicationFactory<ApiMarker> _factory;
    private readonly HttpClient _owner;

    private string? _template;

    private McpWireContext(McpTestClient agent, WebApplicationFactory<ApiMarker> factory, HttpClient owner, string deck)
    {
        _agent = agent;
        _factory = factory;
        _owner = owner;
        Deck = deck;
    }

    public string Deck { get; }

    // A draft template the owner has, made on the first call.
    public async Task<string> TemplateAsync()
    {
        if (_template == null)
        {
            var (isError, template) = await _agent.CallToolAsync("create_template", new { name = "Kickoff", from = "workshop" });
            isError.ShouldBeFalse(template.ToString());
            _template = template.GetProperty("template").GetString()!;
        }

        return _template;
    }

    public static async Task<McpWireContext> SeedAsync(WebApplicationFactory<ApiMarker> factory, HttpClient owner, McpTestClient agent)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
        await DeckSeed.AddSlideAsync(agent, deck, "poll", """{"question":"How big was your last merge request?","options":["Under 50 lines","50 to 200 lines","Over 200 lines"]}""");
        await DeckSeed.AddSlideAsync(agent, deck, "word-cloud", """{"question":"How do you feel?"}""");
        await DeckSeed.AddSlideAsync(agent, deck, "open-text", """{"question":"What would help your team ship smaller changes?"}""");
        await DeckSeed.AddSlideAsync(agent, deck, "qa", "{}");
        using var live = await owner.PostAsync($"/api/decks/{deck}/live", null);
        live.EnsureSuccessStatusCode();

        return new McpWireContext(agent, factory, owner, deck);
    }

    // Posts feedback on a slide as the deck's owner (auto-approved, D4), the one way to seed a top-level comment for
    // answer_feedback/get_feedback: the REST route is person-only (CanCommentAsync), so no MCP tool creates one.
    public async Task<string> FeedbackCommentIdAsync(int slide, string body)
    {
        using var response = await _owner.PostAsJsonAsync($"/api/decks/{Deck}/feedback", new { slide, body });
        response.EnsureSuccessStatusCode();
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        var threads = view.GetProperty("slides").EnumerateArray().Single(s => s.GetProperty("slide").GetInt32() == slide).GetProperty("threads");
        return threads[threads.GetArrayLength() - 1].GetProperty("id").GetString()!;
    }

    // Sends a text file to an upload address a tool answered, as its curl line would, and reads the answer.
    public async Task<JsonElement> PutAsync(string url, string text)
    {
        using var client = _factory.CreateClient();
        using var response = await client.PutAsync(new Uri(url).PathAndQuery, new StringContent(text));
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    // Runs another tool first, as an agent would before the tool under test; fails the case if that tool errors.
    public async Task<JsonElement> SetUpAsync(string tool, object args)
    {
        var (isError, json) = await _agent.CallToolAsync(tool, args);
        isError.ShouldBeFalse($"{tool} (set-up): {json}");
        return json;
    }

    // Turns translations on in these languages with TranslationRowSeed, so a tool under test does not depend on set_translations.
    public Task TranslationsOnAsync(params string[] languages)
        => new TranslationRowSeed(_factory.Services).SettingsAsync(Deck, true, "en", languages);

    public async Task<long> RevisionOfSlideAsync(int slide)
    {
        var deck = await SetUpAsync("get_deck", new { deck = Deck });
        return deck.GetProperty("slides").EnumerateArray().Single(s => s.GetProperty("number").GetInt32() == slide).GetProperty("revision").GetInt64();
    }

    public async Task<JsonElement> CallOnWireAsync(string tool, string argumentsJson)
        => await McpWire.CallToolAsync(_factory, _agent.Tokens.AccessToken, tool, argumentsJson);
}
