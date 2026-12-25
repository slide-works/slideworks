using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.ServerPreviews;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Render.Server;

// preview_deck with server previews on, over the wire, with a fake drawing.
[TestFixture]
[CancelAfter(60000)]
public class PreviewDeckDrawTests : PreviewsOnFixture
{
    private const string BUSY = "The server is busy drawing other previews. Call preview_deck again in a minute.";
    private const string UNAVAILABLE = "The server couldn't draw the slides. Tell the person, and don't install a browser. Give them the player link: ";

    private static readonly JsonSerializerOptions UNESCAPED = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private readonly FakeServerDraws _draws = new();
    private int _before;

    protected override Action<IServiceCollection>? ConfigureTestServices
    {
        get
        {
            var queue = base.ConfigureTestServices;
            return services =>
            {
                queue!(services);
                FakeStoredSlideChecks.Register(services);
                services.AddSingleton<IServerDraws>(_draws);
            };
        }
    }

    // The slide numbers this test's calls asked to have drawn.
    private IReadOnlyList<string> Drawings => [.. _draws.Calls.Skip(_before).Select(call => call.Split(':')[2])];

    [SetUp]
    public void StartClean()
    {
        _draws.Failure = null;
        _draws.Findings = [];
        _draws.SlidePicture = null;
        Factory.Services.GetRequiredService<FakeStoredSlideChecks>().Reset();
        _before = _draws.Calls.Count;
    }

    [Test]
    public async Task Call_WhenAllDrawn_ShouldReturnPicturesAndNoRenderAddress()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 3);
        _draws.Findings = [new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "quote", "Shorten it.")];

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        IsError(result).ShouldBeFalse(result.GetRawText());
        Images(result).ShouldBe(3);
        var structured = result.GetProperty("structuredContent");
        structured.EnumerateObject().Select(p => p.Name).ShouldBe(["slides", "player_url", "share_card_url", "instructions", "images_included", "findings"]);
        Numbers(structured).ShouldBe([1, 2, 3]);
        structured.GetProperty("images_included").GetInt32().ShouldBe(3);
        structured.GetProperty("player_url").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/d/{deck}/ship-smaller");
        structured.GetProperty("share_card_url").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/api/cards/{deck}.png");
        structured.GetProperty("findings")[0].GetProperty("rule").GetString().ShouldBe("overflow");
        var instructions = Instructions(result);
        instructions.ShouldContain("A picture of every slide asked for is attached");
        instructions.ShouldContain("Look at every picture");
        instructions.ShouldContain($"{TestAppFactory.PUBLIC_URL}/d/{deck}/ship-smaller");
        instructions.ShouldNotContain("#token=");
        Drawings.ShouldBe(["1", "2", "3"]);
    }

    [TestCase(12, "Slides 1 to 6 are attached. Slides 7 to 12 weren't drawn. Call preview_deck again with slides 7 to 12.")]
    [TestCase(7, "Slides 1 to 6 are attached. Slide 7 wasn't drawn. Call preview_deck again with slide 7.")]
    public async Task Call_WhenTimeRunsOut_ShouldNameTheSlidesLeft(int count, string status)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, count);
        // Six drawings of this length fill the call's 50 seconds.
        _draws.Failure = _ =>
        {
            Clock.Advance(TimeSpan.FromSeconds(8.5));
            return null;
        };

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        IsError(result).ShouldBeFalse(result.GetRawText());
        Status(result).ShouldBe(status);
        Images(result).ShouldBe(6);
        Numbers(result.GetProperty("structuredContent")).ShouldBe(Enumerable.Range(1, count));
        Drawings.ShouldBe(["1", "2", "3", "4", "5", "6"]);
        _draws.Waits.Skip(_before).First().ShouldBe(TimeSpan.FromSeconds(50));
        _draws.Waits.Skip(_before).Last().ShouldBe(TimeSpan.FromSeconds(7.5));
    }

    [Test]
    public async Task Call_WhenTimeRunsOutBeforeTheFirstSlide_ShouldNameThemAll()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 3);
        _draws.Failure = _ =>
        {
            Clock.Advance(TimeSpan.FromSeconds(50));
            return new TimeoutException();
        };

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        Status(result).ShouldBe("Slides 1 to 3 weren't drawn. Call preview_deck again with slides 1 to 3.");
        Images(result).ShouldBe(0);
        Drawings.ShouldBe(["1"]);
    }

    [TestCase(1, "Slides 2 and 3 are attached. Slide 1 couldn't be drawn: image img_gone.")]
    [TestCase(2, "Slides 1 and 3 are attached. Slide 2 couldn't be drawn: image img_gone.")]
    public async Task Call_WhenOneSlideFails_ShouldDrawTheRestAndNameIt(int failing, string status)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 3);
        _draws.Failure = call => call.EndsWith($":{failing}", StringComparison.Ordinal) ? new RenderingFailedException("image img_gone") : null;

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        IsError(result).ShouldBeFalse(result.GetRawText());
        Status(result).ShouldBe(status);
        Images(result).ShouldBe(2);
        Drawings.ShouldBe(["1", "2", "3"]);
    }

    [Test]
    public async Task Call_WhenSlidesAreAskedOutOfOrder_ShouldGiveSlidesPicturesAndTextAscending()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 9);
        _draws.SlidePicture = number => [(byte)number];
        _draws.Failure = call => call.EndsWith(":3", StringComparison.Ordinal) ? new RenderingFailedException("image img_gone") : null;

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}","slides":[9,3,5]}""");

        Numbers(result.GetProperty("structuredContent")).ShouldBe([3, 5, 9]);
        result.GetProperty("content").EnumerateArray()
            .Where(block => block.GetProperty("type").GetString() == "image")
            .Select(block => (int)Convert.FromBase64String(block.GetProperty("data").GetString()!).Single())
            .ShouldBe([5, 9]);
        Status(result).ShouldBe("Slides 5 and 9 are attached. Slide 3 couldn't be drawn: image img_gone.");
        Drawings.ShouldBe(["3", "5", "9"]);
    }

    [Test]
    public async Task Call_WhenASlideOutlastsItsOwnLimit_ShouldGoOnToTheNext()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 2);
        _draws.Failure = call => call.EndsWith(":1", StringComparison.Ordinal) ? new TimeoutException() : null;

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        Status(result).ShouldBe("Slide 2 is attached. Slide 1 couldn't be drawn: the slide took too long to draw.");
        Drawings.ShouldBe(["1", "2"]);
    }

    [Test]
    public async Task Call_WhenNoBrowserStarts_ShouldGiveThePlayerLink()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 2);
        _draws.Failure = _ => new RendererUnavailableException("Run playwright install chromium.");

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        var player = $"{TestAppFactory.PUBLIC_URL}/d/{deck}/ship-smaller";
        Status(result).ShouldBe($"{UNAVAILABLE}{player}");
        Instructions(result).Split(player).Length.ShouldBe(2, "The player link should be given once.");
        Images(result).ShouldBe(0);
        Drawings.ShouldBe(["1"]);
    }

    [Test]
    public async Task Call_WhenTheServerIsBusy_ShouldSaySo()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 3);
        _draws.Failure = _ => new DrawBusyException();

        var first = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");
        _draws.Failure = call => call.EndsWith(":2", StringComparison.Ordinal) ? new DrawBusyException() : null;
        var later = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        Status(first).ShouldBe(BUSY);
        Images(first).ShouldBe(0);
        Status(later).ShouldBe($"Slide 1 is attached. Slides 2 and 3 weren't drawn. {BUSY}");
        Images(later).ShouldBe(1);
    }

    [Test]
    public async Task Call_WhenOneSlideIsAskedFor_ShouldDrawThatOne()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 3);

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}","slides":[2]}""");

        Numbers(result.GetProperty("structuredContent")).ShouldBe([2]);
        Images(result).ShouldBe(1);
        Drawings.ShouldBe(["2"]);
    }

    [Test]
    public async Task Call_WhenTheDeckHasNoSlides_ShouldSaySo()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 0);

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}"}""");

        IsError(result).ShouldBeFalse(result.GetRawText());
        Status(result).ShouldBe("The deck has no slides yet.");
        Drawings.ShouldBeEmpty();
    }

    [Test]
    public async Task Call_WhenALanguageIsGiven_ShouldDrawItAndLinkThePlayerInIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 1);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");
        _draws.Findings = [new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "quote", "Shorten it.")];

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}","language":"th"}""");

        _draws.Calls.Skip(_before).ShouldBe([$"slide:{deck}:1:th"]);
        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("player_url").GetString()!.ShouldContain("/th/");
        structured.GetProperty("findings")[0].GetProperty("language").GetString().ShouldBe("th");
        Instructions(result).ShouldContain("The pictures are in Thai");
    }

    [Test]
    public async Task Call_WhenTheSlideDoesNotExist_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckAsync(agent, 1);

        var result = await CallAsync(agent, $$"""{"deck":"{{deck}}","slides":[4]}""");

        IsError(result).ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("slides: no slide 4");
        Drawings.ShouldBeEmpty();
    }

    private static async Task<string> DeckAsync(McpTestClient agent, int slides)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        for (var i = 1; i <= slides; i++)
        {
            await DeckSeed.AddQuoteAsync(agent, deck, $"Quote {i}.");
        }
        return deck;
    }

    private async Task<JsonElement> CallAsync(McpTestClient agent, string arguments)
    {
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "preview_deck", arguments);
        var text = McpWire.TextOf(result);
        if (text.StartsWith('{'))
        {
            // A JSON answer written without escapes, so an apostrophe in the allowed words reads as one.
            using var json = JsonDocument.Parse(text);
            text = JsonSerializer.Serialize(json.RootElement, UNESCAPED);
        }
        BrowserWords.ShouldNotAppearIn(text);
        return result;
    }

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var error) && error.GetBoolean();

    private static int Images(JsonElement result)
        => result.GetProperty("content").EnumerateArray().Count(block => block.GetProperty("type").GetString() == "image");

    private static List<int> Numbers(JsonElement structured)
        => structured.GetProperty("slides").EnumerateArray().Select(number => number.GetInt32()).ToList();

    private static string Instructions(JsonElement result) => result.GetProperty("structuredContent").GetProperty("instructions").GetString()!;

    // The paragraph under the heading: which pictures came and what wasn't drawn.
    private static string Status(JsonElement result) => Instructions(result).Split("\n\n")[1];
}
