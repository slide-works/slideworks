using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Render;

// SW-886 K10: preview_deck with a language puts &lang= after the token in the fragment, renders each slide in it, names it
// on measured findings (and the primary on stored ones), links the player in it, and refuses a language the deck lacks.
[TestFixture]
public class PreviewDeckLanguageTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => FakeStoredSlideChecks.Register;

    [SetUp]
    public void ResetFakes()
    {
        Factory.Services.GetRequiredService<FakeRenderEngine>().Reset();
        Factory.Services.GetRequiredService<FakeStoredSlideChecks>().Reset();
    }

    [Test]
    public async Task PreviewDeck_WhenALanguageIsGiven_ShouldPutTheLanguageInThePathNotTheFragment()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);

        var (isError, json) = await agent.CallToolAsync("preview_deck", new { deck, language = "th" });

        isError.ShouldBeFalse(json.GetRawText());
        var template = json.GetProperty("render_url").GetString()!;
        template.ShouldStartWith($"{TestAppFactory.PUBLIC_URL}/th/render/{deck}/{{slide}}#token=");
        template.ShouldNotContain("lang=");
        template.Split("#token=").Length.ShouldBe(2);
    }

    [Test]
    public async Task PreviewDeck_WhenALanguageIsGiven_ShouldRenderEachSlideInThatLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);
        var engine = Factory.Services.GetRequiredService<FakeRenderEngine>();

        var (isError, json) = await agent.CallToolAsync("preview_deck", new { deck, language = "th", slides = new[] { 2, 1 } });

        isError.ShouldBeFalse(json.GetRawText());
        CallsFor(engine, deck).ShouldBe([$"slide:{deck}:2:th", $"slide:{deck}:1:th"]);
    }

    [Test]
    public async Task PreviewDeck_WhenALanguageIsGiven_ShouldNameItOnMeasuredFindingsAndThePrimaryOnStoredOnes()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);
        Factory.Services.GetRequiredService<FakeStoredSlideChecks>().FindingsFor(1, new SlideFinding(1, FindingRule.Fit, FindingSeverity.Error, FindingSource.Stored, "items", "Shorten it."));
        Factory.Services.GetRequiredService<FakeRenderEngine>().FindingsFor(1, "th", new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "text", "Cut it."));

        var (_, thai) = await agent.CallToolAsync("preview_deck", new { deck, language = "th" });
        var (_, primary) = await agent.CallToolAsync("preview_deck", new { deck });

        Languages(thai).ShouldBe(["overflow th", "fit en"]);
        Languages(primary).ShouldBe(["fit en"]);
    }

    [Test]
    public async Task PreviewDeck_WhenNoLanguageIsGivenWhileTranslationsAreOn_ShouldNameThePrimaryOnMeasuredFindings()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);
        Factory.Services.GetRequiredService<FakeRenderEngine>().FindingsFor(1, new SlideFinding(1, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "text", "Cut it."));

        var (isError, json) = await agent.CallToolAsync("preview_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        Languages(json).ShouldBe(["overflow en"]);
    }

    [Test]
    public async Task PreviewDeck_WhenLanguageAsked_ShouldReturnPrefixedPlayerAndRenderUrls()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);

        var (_, json) = await agent.CallToolAsync("preview_deck", new { deck, language = "th" });

        json.GetProperty("player_url").GetString().ShouldBe($"{TestAppFactory.PUBLIC_URL}/th/d/{deck}/ship-smaller");
        json.GetProperty("render_url").GetString()!.ShouldStartWith($"{TestAppFactory.PUBLIC_URL}/th/render/{deck}/{{slide}}#token=");
        json.GetProperty("render_url").GetString()!.ShouldNotContain("lang=");
    }

    [Test]
    public async Task PreviewDeck_WhenALanguageIsGiven_ShouldUseTheSameUrlInTheInstructions()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);
        // No picture for any slide, so the instructions draw them from the URLs.
        Factory.Services.GetRequiredService<FakeRenderEngine>().FailSlide(1, new RendererUnavailableException("Card rendering isn't available"));

        var (_, json) = await agent.CallToolAsync("preview_deck", new { deck, language = "th" });

        var template = json.GetProperty("render_url").GetString()!;
        var instructions = json.GetProperty("instructions").GetString()!;
        instructions.ShouldContain($"\"{template.Replace("{slide}", "$n")}\" slide-$n.png");
        instructions.ShouldContain($"await page.goto(\"{template}\"");
        instructions.ShouldContain("These URLs draw the slides in Thai; lines without a current translation show in the primary language.");
        instructions.ShouldContain(json.GetProperty("player_url").GetString()!);
    }

    [Test]
    public async Task PreviewDeck_WhenThePrimaryIsGiven_ShouldAnswerExactlyAsWithoutALanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);
        var engine = Factory.Services.GetRequiredService<FakeRenderEngine>();

        var (_, plain) = await agent.CallToolAsync("preview_deck", new { deck });
        var (_, primary) = await agent.CallToolAsync("preview_deck", new { deck, language = "en" });

        Strip(primary.GetProperty("render_url").GetString()!).ShouldBe(Strip(plain.GetProperty("render_url").GetString()!));
        primary.GetProperty("player_url").GetString().ShouldBe(plain.GetProperty("player_url").GetString());
        primary.GetProperty("instructions").GetString()!.ShouldNotContain("These URLs draw");
        primary.GetProperty("render_url").GetString()!.ShouldNotContain("lang=");
        CallsFor(engine, deck).ShouldBe([$"slide:{deck}:1", $"slide:{deck}:2", $"slide:{deck}:1", $"slide:{deck}:2"]);
    }

    [Test]
    public async Task PreviewDeck_WhenTheLanguageIsNotOffered_ShouldRefuseBeforeRendering()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);
        var engine = Factory.Services.GetRequiredService<FakeRenderEngine>();

        var (isError, json) = await agent.CallToolAsync("preview_deck", new { deck, language = "ja" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe("ja is not one of this deck's languages (en, th)");
        CallsFor(engine, deck).ShouldBeEmpty();
    }

    [Test]
    public async Task PreviewDeck_WhenALanguageIsGiven_ShouldKeepTheTokenOutOfTheQueryString()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await TranslatedDeckAsync(agent);

        var (_, json) = await agent.CallToolAsync("preview_deck", new { deck, language = "th" });

        var url = new Uri(json.GetProperty("render_url").GetString()!.Replace("{slide}", "1"));
        url.Query.ShouldBeEmpty();
        url.Fragment.ShouldStartWith("#token=");
        url.Fragment.ShouldNotContain("lang=");
        json.GetProperty("player_url").GetString()!.ShouldNotContain("token");
    }

    // The fake keeps its calls across tests of the fixture, so each test reads only its own deck's.
    private static string[] CallsFor(FakeRenderEngine engine, string deck) => engine.Calls.Where(c => c.StartsWith($"slide:{deck}:", StringComparison.Ordinal)).ToArray();

    private static string Strip(string url) => url[..url.IndexOf("#token=", StringComparison.Ordinal)];

    private static string[] Languages(JsonElement result)
        => result.GetProperty("findings").EnumerateArray().Select(f => $"{f.GetProperty("rule").GetString()} {f.GetProperty("language").GetString()}").ToArray();

    private async Task<string> TranslatedDeckAsync(McpTestClient agent)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent, "Ship smaller");
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches.");
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship daily.");
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");
        return deck;
    }
}
