using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Checks;

// SW-886 K10: check_deck checks the primary and then each language of the deck's list (or only the language given), renders a
// translation language only on slides with a current line in it, and names each finding's language while translations are on.
[TestFixture]
public class CheckDeckLanguageTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => FakeStoredSlideChecks.Register;

    private FakeRenderEngine Engine => Factory.Services.GetRequiredService<FakeRenderEngine>();

    private FakeStoredSlideChecks Stored => Factory.Services.GetRequiredService<FakeStoredSlideChecks>();

    private TranslationRowSeed Translations => new(Factory.Services);

    [SetUp]
    public void ResetFakes()
    {
        Engine.Reset();
        Stored.Reset();
    }

    [Test]
    public async Task CheckDeck_WhenTranslationsAreOn_ShouldCheckThePrimaryThenEachLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 3);
        await Translations.SettingsAsync(deck, true, "en", "th", "ja");
        await Translations.LinesAsync(deck, 1, Lines(("th", Current(1)), ("ja", Current(1))));
        await Translations.LinesAsync(deck, 3, Lines(("ja", Current(3))));
        Stored.FindingsFor(2, Finding(2, FindingRule.GenericAlt, FindingSource.Stored));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("languages").EnumerateArray().Select(l => l.GetString()).ShouldBe(["en", "th", "ja"]);
        json.GetProperty("measured").GetBoolean().ShouldBeTrue();
        CallsFor(deck).ShouldBe([$"slide:{deck}:1", $"slide:{deck}:2", $"slide:{deck}:3", $"slide:{deck}:1:th", $"slide:{deck}:1:ja", $"slide:{deck}:3:ja"]);
        Described(json).ShouldBe(["2 genericAlt en"]);
    }

    [Test]
    public async Task CheckDeck_WhenALanguageIsGiven_ShouldCheckOnlyThatLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, true, "en", "th", "ja");
        await Translations.LinesAsync(deck, 1, Lines(("th", Current(1)), ("ja", Current(1))));
        Engine.FindingsFor(1, "th", Finding(1, FindingRule.Overflow, FindingSource.Measured));
        Engine.FindingsFor(1, Finding(1, FindingRule.SmallText, FindingSource.Measured));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, language = "th" });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("languages").EnumerateArray().Select(l => l.GetString()).ShouldBe(["th"]);
        CallsFor(deck).ShouldBe([$"slide:{deck}:1:th"]);
        Described(json).ShouldBe(["1 overflow th"]);
    }

    [Test]
    public async Task CheckDeck_WhenThePrimaryIsGiven_ShouldCheckOnlyThePrimary()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, true, "en", "th");
        await Translations.LinesAsync(deck, 1, Lines(("th", Current(1))));
        Engine.FindingsFor(2, Finding(2, FindingRule.SmallText, FindingSource.Measured));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, language = "en" });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("languages").EnumerateArray().Select(l => l.GetString()).ShouldBe(["en"]);
        CallsFor(deck).ShouldBe([$"slide:{deck}:1", $"slide:{deck}:2"]);
        Described(json).ShouldBe(["2 smallText en"]);
    }

    [Test]
    public async Task CheckDeck_WhenASlideHasNoCurrentLineInALanguage_ShouldNotRenderItInThatLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 3);
        await Translations.SettingsAsync(deck, true, "en", "th", "es");
        await Translations.LinesAsync(deck, 2, Lines(("th", Current(2))));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        CallsFor(deck).Where(c => c.EndsWith(":th", StringComparison.Ordinal)).ShouldBe([$"slide:{deck}:2:th"]);
        CallsFor(deck).ShouldNotContain(c => c.EndsWith(":es", StringComparison.Ordinal));
        json.GetProperty("languages").EnumerateArray().Select(l => l.GetString()).ShouldBe(["en", "th", "es"]);
    }

    [Test]
    public async Task CheckDeck_WhenALineIsStale_ShouldNotCountAsTranslated()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, true, "en", "th");
        await Translations.LinesAsync(deck, 1, Lines(("th", Stale())));
        await Translations.LinesAsync(deck, 2, Lines(("th", Current(2))));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, language = "th" });

        isError.ShouldBeFalse(json.GetRawText());
        CallsFor(deck).ShouldBe([$"slide:{deck}:2:th"]);
    }

    [Test]
    public async Task CheckDeck_WhenFindingsComeFromTwoLanguages_ShouldNameEachLanguageAndKeepTheSort()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, true, "en", "th");
        await Translations.LinesAsync(deck, 1, Lines(("th", Current(1))));
        await Translations.LinesAsync(deck, 2, Lines(("th", Current(2))));
        Stored.FindingsFor(1, Finding(1, FindingRule.GenericAlt, FindingSource.Stored));
        Engine.FindingsFor(1, Finding(1, FindingRule.SmallText, FindingSource.Measured));
        Engine.FindingsFor(1, "th", Finding(1, FindingRule.SmallText, FindingSource.Measured), Finding(1, FindingRule.Overflow, FindingSource.Measured));
        Engine.FindingsFor(2, "th", Finding(2, FindingRule.LowContrast, FindingSource.Measured));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        Described(json).ShouldBe(["1 overflow th", "1 smallText en", "1 smallText th", "1 genericAlt en", "2 lowContrast th"]);
    }

    [Test]
    public async Task CheckDeck_WhenTheLanguageIsNotOffered_ShouldRefuseBeforeRendering()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, true, "en", "th", "ja");

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, language = "es" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe("es is not one of this deck's languages (en, th, ja)");
        CallsFor(deck).ShouldBeEmpty();
    }

    [Test]
    public async Task CheckDeck_WhenTranslationsAreOffAndALanguageIsGiven_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, false, "en", "th");

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, language = "th" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe("th is not one of this deck's languages (en)");
        CallsFor(deck).ShouldBeEmpty();
    }

    [Test]
    public async Task CheckDeck_WhenTheRendererStopsInALanguage_ShouldSayWhichLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 3);
        await Translations.SettingsAsync(deck, true, "en", "th");
        foreach (var slide in new[] { 1, 2, 3 })
        {
            await Translations.LinesAsync(deck, slide, Lines(("th", Current(slide))));
        }
        Engine.FindingsFor(1, "th", Finding(1, FindingRule.Overflow, FindingSource.Measured));
        Engine.FailSlide(2, new RendererUnavailableException("Rendering isn't available"));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, language = "th" });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("measured").GetBoolean().ShouldBeFalse();
        json.GetProperty("error").GetString().ShouldBe("Rendering stopped at slide 2 in Thai, so that slide and everything after it were not measured.");
        CallsFor(deck).ShouldBe([$"slide:{deck}:1:th", $"slide:{deck}:2:th"]);
        Described(json).ShouldBe(["1 overflow th"]);
    }

    [Test]
    public async Task CheckDeck_WhenASlideFailsToRenderInALanguage_ShouldReportRenderFailedForThatLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, true, "en", "th");
        await Translations.LinesAsync(deck, 1, Lines(("th", Current(1))));
        await Translations.LinesAsync(deck, 2, Lines(("th", Current(2))));
        Engine.FailSlide(2, new RenderingFailedException("no slide frame"));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("measured").GetBoolean().ShouldBeTrue();
        Described(json).ShouldBe(["2 renderFailed en", "2 renderFailed th"]);
        CallsFor(deck).ShouldBe([$"slide:{deck}:1", $"slide:{deck}:2", $"slide:{deck}:1:th", $"slide:{deck}:2:th"]);
    }

    [Test]
    public async Task CheckDeck_WhenTranslationsAreOff_ShouldAnswerAsBefore()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 2);
        await Translations.SettingsAsync(deck, false, "en", "th");
        await Translations.LinesAsync(deck, 1, Lines(("th", Current(1))));
        Stored.FindingsFor(2, Finding(2, FindingRule.GenericAlt, FindingSource.Stored));
        Engine.FindingsFor(1, Finding(1, FindingRule.SmallText, FindingSource.Measured));

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });

        isError.ShouldBeFalse(json.GetRawText());
        json.GetProperty("languages").GetArrayLength().ShouldBe(0);
        json.GetProperty("measured").GetBoolean().ShouldBeTrue();
        CallsFor(deck).ShouldBe([$"slide:{deck}:1", $"slide:{deck}:2"]);
        Described(json).ShouldBe(["1 smallText -", "2 genericAlt -"]);
    }

    [Test]
    public async Task CheckDeck_WhenSlidesAreListed_ShouldCheckOnlyThoseInEveryLanguage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await QuoteDeckAsync(agent, 3);
        await Translations.SettingsAsync(deck, true, "en", "th");
        foreach (var slide in new[] { 1, 2, 3 })
        {
            await Translations.LinesAsync(deck, slide, Lines(("th", Current(slide))));
        }

        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck, slides = new[] { 3, 1 } });

        isError.ShouldBeFalse(json.GetRawText());
        CallsFor(deck).ShouldBe([$"slide:{deck}:1", $"slide:{deck}:3", $"slide:{deck}:1:th", $"slide:{deck}:3:th"]);
    }

    private List<string> CallsFor(string deck) => [.. Engine.Calls.Where(c => c.StartsWith($"slide:{deck}:", StringComparison.Ordinal))];

    // Each finding as "{slide} {rule} {language}", with "-" for a null language, in the order returned.
    private static List<string> Described(JsonElement json)
        => [.. json.GetProperty("findings").EnumerateArray().Select(f => $"{f.GetProperty("slide").GetInt32()} {f.GetProperty("rule").GetString()} {f.GetProperty("language").GetString() ?? "-"}")];

    private static SlideFinding Finding(int slide, FindingRule rule, FindingSource source)
        => new(slide, rule, SlideFinding.SeverityOf(rule), source, "text", "Change it.");

    // The quote of slide n is "Quote {n}.", so a line translated from it is current and one from other text is stale.
    private static async Task<string> QuoteDeckAsync(McpTestClient agent, int slides)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent, "Languages");
        for (var n = 1; n <= slides; n++)
        {
            await DeckSeed.AddQuoteAsync(agent, deck, $"Quote {n}.");
        }

        return deck;
    }

    private static (string Text, string From) Current(int slide) => ($"Translated {slide}.", $"Quote {slide}.");

    private static (string Text, string From) Stale() => ("Translated.", "Text the quote no longer has.");

    private static Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>> Lines(params (string Language, (string Text, string From) Quote)[] languages)
        => languages.ToDictionary(l => l.Language, l => (IReadOnlyDictionary<string, (string Text, string From)>)new Dictionary<string, (string Text, string From)> { ["/quote"] = l.Quote });
}
