using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Features.OAuth.Stores;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.LoadHost;

// A deck for a load run, made the way a person and an agent make one: POST /api/decks as the owner, add_slide over MCP
// (slide 1 a quote, slide 2 a poll with its default settings: results live, opens on arrival), then Go live. The harness
// then joins the presentation as the owner (--owner-cookie with OWNER_COOKIE) and moves to the poll slide, so the presentation
// registry and the poll arrival rule open round 1 as they do for a person in the presenter window. With languages
// (LOADHOST_LANGUAGES), the agent also turns translations on and writes both slides' lines in each, as translate_slides does.
// With a question (LOADHOST_QUESTION), slide 2 is that question in place of the poll, with its default settings too.
public sealed record LoadSeed(string DeckId, string Code)
{
    public const int POLL_SLIDE = 2;

    // The test sign-in scheme reads this cookie as well as its header, so the harness can act as the owner.
    public static string OwnerCookie => $"{TestAuthScheme.COOKIE}={OWNER.Email}";

    public static readonly TestUser OWNER = TestUser.Ada;

    private const string REDIRECT = "http://127.0.0.1:33418/callback";

    // LOADHOST_LANGUAGES as a list of codes, or empty when it is unset or blank.
    public static IReadOnlyList<string> LanguagesFromEnvironment() =>
        (Environment.GetEnvironmentVariable("LOADHOST_LANGUAGES") ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    // LOADHOST_QUESTION, or null when it is unset or blank, which seeds the poll.
    public static string? QuestionFromEnvironment() =>
        Environment.GetEnvironmentVariable("LOADHOST_QUESTION") is { } question && !string.IsNullOrWhiteSpace(question) ? question.Trim() : null;

    public static async Task<LoadSeed> CreateAsync(LoadHostApp app, IReadOnlyList<string> languages, string? question = null)
    {
        // As does a question the host doesn't know, or one with languages: the lines below are for the poll's slide.
        var slide = question is null ? Poll() : Question(question);
        if (question != null && languages.Count > 0)
        {
            throw new InvalidOperationException("LOADHOST_QUESTION and LOADHOST_LANGUAGES can't be set together: the load host has lines for the poll only.");
        }
        // A code the host has no lines for fails before anything is made.
        foreach (var language in languages)
        {
            LoadLines.For(language, OWNER.Name);
        }
        using var owner = new HttpClient { BaseAddress = new Uri(app.BaseUrl) };
        owner.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, OWNER.Email);
        // A signed-in write needs the app's own Origin (CrossSiteWriteGuard), as the browser sends it.
        owner.DefaultRequestHeaders.Add("Origin", app.BaseUrl);
        var created = await owner.PostAsJsonAsync("/api/decks", new { title = "Load run" });
        created.EnsureSuccessStatusCode();
        var deckId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;

        await using (var agent = await ConnectAgentAsync(app))
        {
            await AddSlideAsync(agent, deckId, "quote", new { quote = "Small batches ship sooner", attribution = OWNER.Name });
            await AddSlideAsync(agent, deckId, slide.Layout, slide.Slots);
            if (languages.Count > 0)
            {
                await TranslateAsync(agent, deckId, languages);
            }
        }

        var live = await owner.PostAsync($"/api/decks/{deckId}/live", null);
        live.EnsureSuccessStatusCode();
        var code = (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;

        return new LoadSeed(deckId, code);
    }

    private static (string Layout, object Slots) Poll() => ("poll", new
    {
        question = "How big was your last merge request?",
        options = new[] { "Under 50 lines", "50 to 200 lines", "Over 200 lines", "I don't remember" },
    });

    // The questions at their fullest: a run-off over eight items, eight statements on the longest scale (ten steps), and 100
    // points or quadratic votes over eight options.
    private static (string Layout, object Slots) Question(string name)
    {
        const string fix = "What should we fix first?";
        string[] items =
        [
            "Slow test runs", "Flaky deploys", "Unclear tickets", "Too many meetings",
            "Old laptops", "Noisy alerts", "Long code reviews", "Missing documentation",
        ];
        return name switch
        {
            "ranking" => ("ranking", new { question = fix, items, find = "winner" }),
            "scales" => ("scales", new
            {
                question = "How true is this of our team today?",
                statements = new[]
                {
                    "We know who our users are", "We talk about what went wrong", "We can ship without permission",
                    "Everyone knows this quarter's goal", "Our tests tell us when we break something",
                    "A new joiner can ship in the first week", "We finish what we start", "We have time to tidy up",
                },
                min = 1,
                max = 10,
                minLabel = "Not at all",
                maxLabel = "Completely",
            }),
            "points" => ("points", new { question = fix, options = items, voting = "points" }),
            "quadratic" => ("points", new { question = fix, options = items, voting = "quadratic" }),
            _ => throw new InvalidOperationException($"LOADHOST_QUESTION: the load host has no question {name}; use ranking, scales, points or quadratic."),
        };
    }

    private static async Task AddSlideAsync(McpClient agent, string deckId, string layout, object slots) =>
        await CallAsync(agent, "add_slide", new Dictionary<string, object?>
        {
            ["deck"] = deckId,
            ["layout"] = layout,
            ["slots"] = JsonSerializer.SerializeToElement(slots),
        });

    // set_translations (on, primary en, the languages), then translate_slides once per language with every line of both slides.
    // Each language reads the slides' revisions again, so a write by the one before is never read as stale.
    private static async Task TranslateAsync(McpClient agent, string deckId, IReadOnlyList<string> languages)
    {
        await CallAsync(agent, "set_translations", new Dictionary<string, object?>
        {
            ["deck"] = deckId,
            ["enabled"] = true,
            ["primary"] = "en",
            ["languages"] = languages,
        });
        foreach (var language in languages)
        {
            var lines = LoadLines.For(language, OWNER.Name);
            using var deck = JsonDocument.Parse(await CallAsync(agent, "get_deck", new Dictionary<string, object?> { ["deck"] = deckId }));
            var revisions = deck.RootElement.GetProperty("slides").EnumerateArray()
                .ToDictionary(slide => slide.GetProperty("number").GetInt32(), slide => slide.GetProperty("revision").GetInt64());
            await CallAsync(agent, "translate_slides", new Dictionary<string, object?>
            {
                ["deck"] = deckId,
                ["language"] = language,
                ["slides"] = lines.Select(slide => new { slide = slide.Key, revision = revisions[slide.Key], lines = slide.Value }).ToList(),
            });
        }
    }

    // A tool's text; a failed call throws with it.
    private static async Task<string> CallAsync(McpClient agent, string tool, Dictionary<string, object?> arguments)
    {
        var result = await agent.CallToolAsync(tool, arguments);
        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        return result.IsError ?? false ? throw new InvalidOperationException($"{tool} failed: {text}") : text;
    }

    private static async Task<McpClient> ConnectAgentAsync(LoadHostApp app)
    {
        var transport = new HttpClientTransport(new HttpClientTransportOptions
        {
            Endpoint = new Uri(app.Services.GetRequiredService<IPublicUrls>().Mcp),
            AdditionalHeaders = new Dictionary<string, string> { ["Authorization"] = $"Bearer {await IssueAgentTokenAsync(app)}" },
        });
        return await McpClient.CreateAsync(transport);
    }

    // The owner's MCP access token, from the seams an OAuth flow ends in, as AgentSeed does for the acceptance app.
    public static async Task<string> IssueAgentTokenAsync(LoadHostApp app)
    {
        using var scope = app.Services.CreateScope();
        var services = scope.ServiceProvider;
        var person = await TestPeople.SignInAsync(services, OWNER);
        var client = await services.GetRequiredService<IOAuthClients>().RegisterAsync(new ClientRegistration("Load", [REDIRECT]));
        var mcpUrl = services.GetRequiredService<IPublicUrls>().Mcp;
        var tokens = await services.GetRequiredService<IAgentTokens>().IssueAsync(new CodeGrant(client.ClientId, person.Id, "decks", mcpUrl));
        return tokens.AccessToken;
    }
}
