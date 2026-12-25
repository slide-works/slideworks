using System.Net.Http.Json;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Off;

// With server previews off, the three tools that follow the setting answer what they answered before the setting existed.
// The golden files beside this class were captured from the tools as they were then: never rewrite one to make a test
// pass. Tokens, ids and the public URL are masked, and so is the footer's date (the day the test runs) on both sides.
[TestFixture]
[CancelAfter(60000)]
public partial class OffSurfaceTests : ApiTestFixture
{
    private static readonly string[] TOOLS = ["image_guide", "preview_deck", "try_page"];

    private static readonly JsonSerializerOptions READABLE = new()
    {
        WriteIndented = true,
        NewLine = "\n",
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private readonly Dictionary<string, string> _masks = new(StringComparer.Ordinal);

    [Test]
    public async Task ToolsList_WhenOff_ShouldMatchTheGoldenFiles()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tools = message.GetProperty("result").GetProperty("tools").EnumerateArray()
            .ToDictionary(tool => tool.GetProperty("name").GetString()!);
        foreach (var name in TOOLS)
        {
            Readable(tools[name]).ShouldBe(Golden($"tools-list.{name}.json"), name);
        }
    }

    [Test]
    public async Task Answers_WhenOff_ShouldMatchTheGoldenFiles()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var page = await MakePageAsync();
        var deck = await TwoSlideDeckAsync(agent);
        _masks[page] = "<page>";
        _masks[deck] = "<deck>";

        var newPage = await CallAsync(agent, "try_page", new { text = "Three slides about **sprint**.", template = "talk" });
        var savedPage = await CallAsync(agent, "try_page", new { page, template = "talk" });
        var guide = await CallAsync(agent, "image_guide", new { });
        var kind = await CallAsync(agent, "image_guide", new { kind = "line", template = "talk" });
        var pictured = await CallAsync(agent, "preview_deck", new { deck });
        Factory.Services.GetRequiredService<FakeRenderEngine>().FailSlide(2, new RendererUnavailableException("Card rendering isn't available"));
        var unpictured = await CallAsync(agent, "preview_deck", new { deck });

        this.ShouldSatisfyAllConditions(
            () => Masked(McpWire.TextOf(newPage)).ShouldBe(Golden("try_page.new-page.md"), "try_page.new-page.md"),
            () => Readable(newPage.GetProperty("structuredContent")).ShouldBe(Golden("try_page.new-page.json"), "try_page.new-page.json"),
            () => Masked(McpWire.TextOf(savedPage)).ShouldBe(Golden("try_page.saved-page.md"), "try_page.saved-page.md"),
            () => Readable(savedPage.GetProperty("structuredContent")).ShouldBe(Golden("try_page.saved-page.json"), "try_page.saved-page.json"),
            () => Readable(guide.GetProperty("structuredContent")).ShouldBe(Golden("image_guide.json"), "image_guide.json"),
            () => Readable(kind.GetProperty("structuredContent")).ShouldBe(Golden("image_guide.kind.json"), "image_guide.kind.json"),
            () => Readable(pictured.GetProperty("structuredContent")).ShouldBe(Golden("preview_deck.pictured.json"), "preview_deck.pictured.json"),
            () => Readable(unpictured.GetProperty("structuredContent")).ShouldBe(Golden("preview_deck.unpictured.json"), "preview_deck.unpictured.json"));
    }

    private async Task<JsonElement> CallAsync(McpTestClient agent, string tool, object arguments)
    {
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, JsonSerializer.Serialize(arguments));
        (result.TryGetProperty("isError", out var error) && error.GetBoolean()).ShouldBeFalse(result.GetRawText());
        return result;
    }

    private async Task<string> MakePageAsync()
    {
        using var response = await Client.PostAsJsonAsync("/api/pages", new { name = "Release numbers", shortName = "release-numbers", purpose = "Checks.", text = "Show the numbers." });
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    private static async Task<string> TwoSlideDeckAsync(McpTestClient agent)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches.");
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship daily.");
        return deck;
    }

    private string Readable(JsonElement json) => Masked(JsonSerializer.Serialize(json, READABLE)) + "\n";

    private string Masked(string text)
    {
        var masked = Token().Replace(text.ReplaceLineEndings("\n"), "token=<token>").Replace(TestAppFactory.PUBLIC_URL, "<public-url>");
        return _masks.Aggregate(FooterDate().Replace(masked, "<date>"), (current, mask) => current.Replace(mask.Key, mask.Value));
    }

    private static string Golden(string file)
    {
        var source = Directory.GetParent(JsonShape.ScreensDirectory())!.Parent!.FullName;
        var path = Path.Combine(source, "SlideWorks.WebApi.Tests", "ServerPreviews", "Off", file);
        File.Exists(path).ShouldBeTrue($"No golden file at {path}.");
        return FooterDate().Replace(File.ReadAllText(path).ReplaceLineEndings("\n"), "<date>");
    }

    [GeneratedRegex(@"token=[0-9]+\.[A-Za-z0-9_\-]+")]
    private static partial Regex Token();

    [GeneratedRegex(@"(?<=footerDateLabel\W+)[0-9]{1,2} [A-Z][a-z]{2} [0-9]{4}")]
    private static partial Regex FooterDate();
}
