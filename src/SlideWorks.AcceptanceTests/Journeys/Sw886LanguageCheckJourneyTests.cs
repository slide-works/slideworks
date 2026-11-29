using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-886's agent side with the real render engine and the built bundle: check_deck and preview_deck in a language. Sam's deck
// goes in over MCP (create_deck, add_slide, set_translations, translate_slides).
public class Sw886LanguageCheckJourneyTests : AcceptanceTest
{
    private const string QUOTE = "Small batches ship sooner";
    private const string QUOTE_THAI = "ชุดเล็กส่งเร็วกว่า";
    private const string ATTRIBUTION = "Sam Rivera";
    private const string ATTRIBUTION_THAI = "แซม ริเวร่า";
    private const int POINTS = 6;
    private const string LONG_THAI_POINT = "กขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญ"
        + "กขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญกขคงจฉชซฌญ";

    // Slide 2 fits in English (six short points) and holds Thai that does not. translate_slides refuses that Thai for fit
    // (WebApi.Tests TranslateSlidesFitTests has the same six points of 190 letters), so the Thai lines are written straight to
    // the slide row, the way Sw3CheckJourneyTests seeds its legacy row: a deck whose Thai was saved before the fit rules
    // tightened still holds such a slide, and the check must find it. Only Thai overflows, and every finding names Thai.
    [Test]
    public async Task CheckDeck_WhenAThaiLineOverflows_ShouldReportItWithLanguageThOnly()
    {
        var deckId = await GuestLanguageSeed.CreateDeckAsync("Thai overflow", async (agent, id) =>
        {
            await agent.AddSlideAsync(id, "quote", new { quote = QUOTE, attribution = ATTRIBUTION });
            await agent.AddSlideAsync(id, "bullets", new
            {
                headline = "Ship small batches",
                items = Enumerable.Range(1, POINTS).Select(point => $"Point {point}").ToArray(),
            });
            await agent.OfferThaiAsync(id);
        });
        await WriteThaiPointsAsync(deckId);
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);

        var result = await AgentSeed.CallAsync(agent, "check_deck", new() { ["deck"] = deckId });

        result.GetProperty("measured").GetBoolean().ShouldBeTrue();
        result.GetProperty("error").ValueKind.ShouldBe(JsonValueKind.Null);
        result.GetProperty("languages").EnumerateArray().Select(language => language.GetString()).ShouldBe(["en", "th"]);
        var overflows = result.GetProperty("findings").EnumerateArray().Where(f => f.GetProperty("rule").GetString() == "overflow").ToList();
        overflows.ShouldNotBeEmpty();
        overflows.ShouldAllBe(f => f.GetProperty("slide").GetInt32() == 2 && f.GetProperty("language").GetString() == "th");
        result.GetProperty("findings").EnumerateArray().ShouldNotContain(f => f.GetProperty("language").GetString() == "en" && f.GetProperty("severity").GetString() == "error");
    }

    // preview_deck in Thai: the render URL carries the language in its fragment, and the page it opens draws the Thai lines.
    [Test]
    public async Task PreviewDeck_WhenThaiIsAsked_ShouldDrawTheSlideInThai()
    {
        var deckId = await GuestLanguageSeed.CreateDeckAsync("Thai preview", async (agent, id) =>
        {
            await agent.AddSlideAsync(id, "quote", new { quote = QUOTE, attribution = ATTRIBUTION });
            await agent.OfferThaiAsync(id);
            await agent.TranslateToThaiAsync(id, 1, new() { ["/quote"] = QUOTE_THAI, ["/attribution"] = ATTRIBUTION_THAI });
        });
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);

        var preview = await AgentSeed.CallAsync(agent, "preview_deck", new() { ["deck"] = deckId, ["slides"] = new[] { 1 }, ["language"] = "th" });

        var renderUrl = preview.GetProperty("render_url").GetString().ShouldNotBeNull();
        renderUrl.ShouldEndWith("&lang=th");
        await Page.GotoAsync(renderUrl.Replace("{slide}", "1"));
        var slide = Page.GetByTestId("render-slide");
        await Expect(slide).ToContainTextAsync(QUOTE_THAI, new() { UseInnerText = true });
        await Expect(slide).ToContainTextAsync(ATTRIBUTION_THAI, new() { UseInnerText = true });
        await Expect(slide).Not.ToContainTextAsync(QUOTE, new() { UseInnerText = true });
    }

    // Replaces slide 2's Thai lines with six points far too long for the slide, each recorded as translated from the English
    // point it sits on so that the line is current: {"th": {"/items/0": {"text": "...", "from": "Point 1"}, ...}}.
    private static async Task WriteThaiPointsAsync(string deckId)
    {
        var lines = Enumerable.Range(0, POINTS).ToDictionary(point => $"/items/{point}", point => new { text = LONG_THAI_POINT, from = $"Point {point + 1}" });
        await using var scope = AcceptanceApp.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Slides.SingleAsync(slide => slide.DeckId == deckId && slide.DeletedAt == null && slide.Position == 1);
        row.TranslationsJson = JsonSerializer.Serialize(new { th = lines });
        await db.SaveChangesAsync();
    }
}
