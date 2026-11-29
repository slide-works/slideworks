using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-886's owner side on the real app: the deck page's Translations card, the coverage an agent's translate_slides leaves
// behind, and Preview in. Sam's deck goes in over MCP (create_deck, add_slide, set_translations, translate_slides); the
// rest is the browser. A change is proved by reading the card's own route back, not by the click having happened.
public class Sw886TranslationsCardJourneyTests : AcceptanceTest
{
    private const string QUOTE = "Small batches ship sooner";
    private const string QUOTE_CHANGED = "Small batches ship much sooner";
    private const string QUOTE_THAI = "ชุดเล็กส่งเร็วกว่า";
    private const string ATTRIBUTION = "Sam Rivera";
    private const string ATTRIBUTION_THAI = "แซม ริเวร่า";
    private const float PUSH_TIMEOUT = 15_000;

    // Criteria 1: the owner turns the switch on and adds Thai from the card; the Thai row shows "0 of N" and the activity
    // feed holds both changes.
    [Test]
    public async Task Card_WhenTheOwnerTurnsTranslationsOnAndAddsThai_ShouldShowThaiAndLogBothChanges()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deckId = await CreateDeckAsync(agent, "Card on and Thai", 2);
        await SignIn.AsAsync(Page, TestUser.Sam);
        var deckPage = new DeckPage(Page);
        var card = new TranslationsCard(Page);
        await deckPage.GotoAsync(deckId);
        await Expect(card.Switch).ToHaveAttributeAsync("aria-checked", "false", new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.OffNote).ToContainTextAsync("Off. Guests see the slides in English only.");

        await card.Switch.ClickAsync();

        await Expect(card.Switch).ToHaveAttributeAsync("aria-checked", "true");
        await Expect(card.OffNote).ToHaveCountAsync(0);
        await Expect(card.Rows).ToHaveCountAsync(0);
        await Expect(card.Add).ToBeEnabledAsync();

        await Expect(card.Add).ToHaveAccessibleNameAsync("Add a language");

        await card.Add.SelectOptionAsync("th");

        await Expect(card.Rows).ToHaveCountAsync(1);
        await Expect(card.RowOf("ไทย", "Thai")).ToHaveCountAsync(1);
        await Expect(card.RowRemove).ToHaveAccessibleNameAsync("Remove Thai");
        var view = await ReadCardAsync(deckId);
        view.GetProperty("enabled").GetBoolean().ShouldBeTrue();
        view.GetProperty("primary").GetString().ShouldBe("en");
        var thai = view.GetProperty("languages").EnumerateArray().Single();
        thai.GetProperty("code").GetString().ShouldBe("th");
        thai.GetProperty("lines").GetInt32().ShouldBe(4);
        thai.GetProperty("current").GetInt32().ShouldBe(0);
        // Two quote slides with a quote and an attribution each: four lines, none translated yet.
        await Expect(card.RowCount).ToHaveTextAsync("0 of 4");
        await Expect(card.Error).ToHaveCountAsync(0);
        await Expect(deckPage.ActivityRows.Filter(new() { HasTextRegex = new Regex("turned translations on, with English as the primary language, with no other languages yet") }))
            .ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
        await Expect(deckPage.ActivityRows.Filter(new() { HasTextRegex = new Regex(@"\bwith Thai\b") })).ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
    }

    // Criteria 2: an agent translates all but one line, then changes a translated slide's English. With no reload, the
    // Thai row names the slide with the missing line and the slide that went out of date.
    [Test]
    public async Task Card_WhenAnAgentTranslatesAndTheOwnerEditsASlide_ShouldShowMissingAndOutOfDateSlides()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deckId = await CreateDeckAsync(agent, "Card coverage", 3);
        await AgentSeed.CallAsync(agent, "set_translations", new() { ["deck"] = deckId, ["enabled"] = true, ["primary"] = "en", ["languages"] = new[] { "th" } });
        await TranslateAsync(agent, deckId, 1, new() { ["/quote"] = QUOTE_THAI, ["/attribution"] = ATTRIBUTION_THAI });
        await TranslateAsync(agent, deckId, 2, new() { ["/quote"] = QUOTE_THAI, ["/attribution"] = ATTRIBUTION_THAI });
        await TranslateAsync(agent, deckId, 3, new() { ["/quote"] = QUOTE_THAI });
        await SignIn.AsAsync(Page, TestUser.Sam);
        var card = new TranslationsCard(Page);
        await new DeckPage(Page).GotoAsync(deckId);
        await Expect(card.RowCount).ToHaveTextAsync("5 of 6", new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.RowStatus).ToHaveTextAsync(["1 missing · slide 3"]);

        var deck = await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = deckId });
        var revision = deck.GetProperty("slides").EnumerateArray().First().GetProperty("revision").GetInt64();
        await AgentSeed.CallAsync(agent, "update_slide", new()
        {
            ["deck"] = deckId,
            ["slide"] = 1,
            ["revision"] = revision,
            ["slots"] = new { quote = QUOTE_CHANGED, attribution = ATTRIBUTION },
        });

        await Expect(card.RowStatus).ToHaveTextAsync(["1 missing · slide 3", "1 out of date · slide 1"], new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.RowCount).ToHaveTextAsync("4 of 6");
        var thai = (await ReadCardAsync(deckId)).GetProperty("languages").EnumerateArray().Single();
        thai.GetProperty("missingSlides").EnumerateArray().Select(n => n.GetInt32()).ShouldBe([3]);
        thai.GetProperty("staleSlides").EnumerateArray().Select(n => n.GetInt32()).ShouldBe([1]);
        await Expect(card.Error).ToHaveCountAsync(0);
    }

    // Criteria 3: Preview in opens the player in Thai in a new tab; the translated line shows in Thai and the untranslated
    // one stays in English.
    [Test]
    public async Task PreviewIn_WhenTheOwnerPicksThai_ShouldOpenThePlayerInThaiWithUntranslatedLinesInEnglish()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deckId = await CreateDeckAsync(agent, "Preview in Thai", 2);
        await AgentSeed.CallAsync(agent, "set_translations", new() { ["deck"] = deckId, ["enabled"] = true, ["primary"] = "en", ["languages"] = new[] { "th" } });
        await TranslateAsync(agent, deckId, 1, new() { ["/quote"] = QUOTE_THAI });
        await TranslateAsync(agent, deckId, 2, new() { ["/quote"] = QUOTE_THAI });
        // Slide 1's English changes after it was translated, so its Thai line is out of date.
        var deck = await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = deckId });
        var revision = deck.GetProperty("slides").EnumerateArray().First().GetProperty("revision").GetInt64();
        await AgentSeed.CallAsync(agent, "update_slide", new()
        {
            ["deck"] = deckId,
            ["slide"] = 1,
            ["revision"] = revision,
            ["slots"] = new { quote = QUOTE_CHANGED, attribution = ATTRIBUTION },
        });
        await SignIn.AsAsync(Page, TestUser.Sam);
        var card = new TranslationsCard(Page);
        await new DeckPage(Page).GotoAsync(deckId);
        await Expect(card.RowCount).ToHaveTextAsync("1 of 4", new() { Timeout = PUSH_TIMEOUT });
        await card.Preview.ClickAsync();
        await Expect(card.PreviewItems).ToHaveTextAsync(["ไทย"]);

        var tab = await Page.RunAndWaitForPopupAsync(() => card.PreviewItem("ไทย").ClickAsync());

        var player = new PlayerPage(tab);
        // Slide 1: the Thai line is out of date, so the new English shows. Its attribution has no Thai.
        await Expect(player.Slide(1)).ToContainTextAsync(QUOTE_CHANGED, new() { UseInnerText = true, Timeout = PUSH_TIMEOUT });
        await Expect(player.Slide(1)).Not.ToContainTextAsync(QUOTE_THAI, new() { UseInnerText = true });
        await Expect(player.Slide(1)).ToContainTextAsync(ATTRIBUTION, new() { UseInnerText = true });
        // Slide 2 is not the visible one, so its text is read as it is in the page.
        await Expect(player.Slide(2)).ToContainTextAsync(QUOTE_THAI);
        await Expect(player.Slide(2)).Not.ToContainTextAsync(QUOTE);
        await Expect(player.Slide(2)).ToContainTextAsync(ATTRIBUTION);
        await Expect(player.Slide(2)).Not.ToContainTextAsync(ATTRIBUTION_THAI);
        Regex.IsMatch(tab.Url, $@"/d/{deckId}(/[^?#]*)?\?language=th").ShouldBeTrue(tab.Url);
    }

    // Sam's deck with the given number of quote slides, translations off.
    private static async Task<string> CreateDeckAsync(ModelContextProtocol.Client.McpClient agent, string title, int slides)
    {
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
        var deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
        for (var i = 0; i < slides; i++)
        {
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = "quote", ["slots"] = new { quote = QUOTE, attribution = ATTRIBUTION } });
        }
        return deckId;
    }

    // Writes Thai lines for one slide at the revision get_deck shows for it now.
    private static async Task TranslateAsync(ModelContextProtocol.Client.McpClient agent, string deckId, int slide, Dictionary<string, string> lines)
    {
        var deck = await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = deckId });
        var revision = deck.GetProperty("slides").EnumerateArray().ElementAt(slide - 1).GetProperty("revision").GetInt64();
        await AgentSeed.CallAsync(agent, "translate_slides", new()
        {
            ["deck"] = deckId,
            ["language"] = "th",
            ["slides"] = new[] { new Dictionary<string, object> { ["slide"] = slide, ["revision"] = revision, ["lines"] = lines } },
        });
    }

    // The card's view as the server holds it.
    private async Task<JsonElement> ReadCardAsync(string deckId)
    {
        var response = await Page.APIRequest.GetAsync($"/api/decks/{deckId}/translations");
        response.Status.ShouldBe(200, await response.TextAsync());
        return JsonDocument.Parse(await response.TextAsync()).RootElement;
    }
}
