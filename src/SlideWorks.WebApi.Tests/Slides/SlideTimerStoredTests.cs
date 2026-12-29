using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Translations;
using static SlideWorks.WebApi.Tests.Slides.SlideCalls;

namespace SlideWorks.WebApi.Tests.Slides;

// A stored timer is part of what a stored slide is checked against: by check_deck after the deck's look has changed,
// and by a translation of the slide.
[TestFixture]
[CancelAfter(60000)]
public class SlideTimerStoredTests : ApiTestFixture
{
    private const string BULLETS = """{"headline":"Write the check before the agent runs","items":["Pairs"]}""";
    private const string TIMER = """{"seconds":300,"start":"onArrival","chime":false}""";
    private const string BESIDE = "too much text to fit in 2 lines beside the timer (it wraps to about 3 even at the smallest size); shorten it";

    // Two lines at the full width, three beside the ring.
    private static readonly string LONG = new('W', 49);

    [Test]
    public async Task CheckDeck_WhenSlidesHaveTimers_ShouldReportNothing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddTimedAsync(agent, deck, "bullets", BULLETS);
        await AddTimedAsync(agent, deck, "timer", """{"headline":"Lab 2"}""");

        var findings = await FindingsAsync(agent, deck);

        findings.ShouldBeEmpty();
    }

    // No tool stores such a slide, so the timer is put on the row: it stands for a look whose fonts got wider. big-number
    // is a layout the workshop template leaves out, which is checked by a second route.
    [TestCase("talk", "bullets", "\"items\":[\"Pairs\"]")]
    [TestCase("workshop", "big-number", "\"value\":\"42\",\"caption\":\"checks\"")]
    public async Task CheckDeck_WhenAHeadlineNoLongerFitsBesideTheTimer_ShouldReportIt(string template, string layout, string others)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await OkAsync(agent, "create_deck", new { title = "Q3 roadmap", template });
        var id = deck.GetProperty("deck").GetString()!;
        await DeckSeed.AddSlideAsync(agent, id, layout, $$"""{"headline":"{{LONG}}",{{others}}}""");
        var before = await FindingsAsync(agent, id);
        await StoreTimerAsync(id);

        var after = await FindingsAsync(agent, id);

        before.ShouldNotContain(message => message.Contains("beside the timer", StringComparison.Ordinal));
        after.ShouldContain(message => message.StartsWith($"{layout}.headline: headline: {BESIDE}", StringComparison.Ordinal));
    }

    [Test]
    public async Task TranslateSlides_WhenATranslatedHeadlineFitsOnlyWithoutTheRing_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", BULLETS);
        await AddTimedAsync(agent, deck, "bullets", BULLETS);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "es");

        var (plainRefused, plain) = await TranslateAsync(agent, deck, 1, LONG);
        var (isError, json) = await TranslateAsync(agent, deck, 2, LONG);

        plainRefused.ShouldBeFalse(plain.ToString());
        isError.ShouldBeTrue(json.ToString());
        json.GetString().ShouldBe($"slide 2 in Spanish: bullets.headline: headline: {BESIDE}");
    }

    // The label of a timer slide is the deck's own headline, in a translated view too.
    [Test]
    public async Task TranslateSlides_WhenTheSlideIsATimerSlide_ShouldAcceptAndKeepTheDecksLabel()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddTimedAsync(agent, deck, "timer", """{"headline":"Lab 2"}""");
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "es");

        var (isError, json) = await TranslateAsync(agent, deck, 1, "Práctica 2");
        var play = await Client.GetFromJsonAsync<JsonElement>($"/es/api/play/{deck}");

        isError.ShouldBeFalse(json.ToString());
        var slide = play.GetProperty("slides")[0];
        slide.GetProperty("slots").GetProperty("headline").GetString().ShouldBe("Práctica 2");
        slide.GetProperty("timer").GetProperty("label").GetString().ShouldBe("Lab 2");
    }

    private static Task AddTimedAsync(McpTestClient agent, string deck, string layout, string slots)
    {
        using var given = JsonDocument.Parse(slots);
        using var timer = JsonDocument.Parse("""{"minutes":5}""");
        return OkAsync(agent, "add_slide", new { deck, layout, slots = given.RootElement.Clone(), timer = timer.RootElement.Clone() });
    }

    private async Task StoreTimerAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var changed = await db.Slides.Where(s => s.DeckId == deck).ExecuteUpdateAsync(set => set.SetProperty(s => s.TimerJson, TIMER));
        changed.ShouldBe(1);
    }

    private static async Task<IReadOnlyList<string>> FindingsAsync(McpTestClient agent, string deck)
    {
        var (isError, json) = await agent.CallToolAsync("check_deck", new { deck });
        isError.ShouldBeFalse(json.ToString());
        return [.. json.GetProperty("findings").EnumerateArray()
            .Where(f => f.GetProperty("source").GetString() == "stored")
            .Select(f => f.GetProperty("message").GetString()!)];
    }

    private static async Task<(bool IsError, JsonElement Json)> TranslateAsync(McpTestClient agent, string deck, int number, string headline)
    {
        var revision = (await SlidesAsync(agent, deck))[number - 1].GetProperty("revision").GetInt64();
        var lines = new Dictionary<string, string> { ["/headline"] = headline };
        return await agent.CallToolAsync("translate_slides", new { deck, language = "es", slides = new[] { new { slide = number, revision, lines } } });
    }
}
