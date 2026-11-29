using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The caption context (SW-884 L9, SW-943 K2): the slide's lines, a glossary from SW-883's stored translations, the recent finals.
[TestFixture]
[CancelAfter(60000)]
public class CaptionContextTests : ApiTestFixture
{
    private const string LONG_LINE = "A headline that keeps going past eighty characters so the glossary must leave it out entirely";

    [Test]
    public async Task Build_WhenSlideHasStoredTranslations_ShouldSendThemAsGlossary()
    {
        var deck = await DeckWithThaiAsync("""{ "headline": "Small steps win", "items": ["Ship daily", "Merge often"] }""",
            ("/headline", "ก้าวเล็กชนะ", "Small steps win"), ("/items/0", "ส่งทุกวัน", "Ship daily"));

        var context = await BuildAsync(deck, 1, "en", "th", ["Earlier line"]);

        context.SlideLines.ShouldBe(["Small steps win", "Ship daily", "Merge often"]);
        context.Glossary.Select(t => (t.Source, t.Target)).ShouldBe([("Small steps win", "ก้าวเล็กชนะ"), ("Ship daily", "ส่งทุกวัน")]);
        context.RecentLines.ShouldBe(["Earlier line"]);
    }

    [Test]
    public async Task Build_WhenLineLongerThan80_ShouldLeaveItOutOfGlossary()
    {
        var deck = await DeckWithThaiAsync("{ \"headline\": \"" + LONG_LINE + "\", \"items\": [\"Ship daily\"] }",
            ("/headline", "ยาวมาก", LONG_LINE), ("/items/0", "ส่งทุกวัน", "Ship daily"));

        var context = await BuildAsync(deck, 1, "en", "th", []);

        context.SlideLines.ShouldContain(LONG_LINE);
        context.Glossary.Select(t => t.Source).ShouldBe(["Ship daily"]);
    }

    [TestCase(80, true)]
    [TestCase(81, false)]
    public async Task Build_WhenThaiLineAtTheLimit_ShouldCountTextElementsNotUtf16Units(int elements, bool inGlossary)
    {
        var line = string.Concat(Enumerable.Repeat("\u0e01\u0e49", elements));
        var deck = await DeckWithThaiAsync("{ \"headline\": \"Hi\", \"items\": [\"" + line + "\"] }", ("/items/0", "ok", line));

        var context = await BuildAsync(deck, 1, "en", "th", []);

        context.Glossary.Select(t => t.Source).ShouldBe(inGlossary ? [line] : []);
    }

    [Test]
    public async Task Build_WhenMoreThanThreeRecentFinals_ShouldKeepTheLastThreeInOrder()
    {
        var deck = await DeckWithThaiAsync("""{ "headline": "Small steps win", "items": ["Ship daily"] }""");
        string[] recent = ["one", "two", "three", "four", "five"];

        var inRange = await BuildAsync(deck, 1, "en", "th", recent);
        var outOfRange = await BuildAsync(deck, 9, "en", "th", recent);

        inRange.RecentLines.ShouldBe(["three", "four", "five"]);
        outOfRange.RecentLines.ShouldBe(["three", "four", "five"]);
    }

    [Test]
    public async Task Build_WhenSlideNumberOutOfRange_ShouldReturnOnlyRecentLines()
    {
        var deck = await DeckWithThaiAsync("""{ "headline": "Small steps win", "items": ["Ship daily"] }""");

        var context = await BuildAsync(deck, 9, "en", "th", ["Earlier line"]);

        context.SlideLines.ShouldBeEmpty();
        context.Glossary.ShouldBeEmpty();
        context.RecentLines.ShouldBe(["Earlier line"]);
    }

    private async Task<string> DeckWithThaiAsync(string slots, params (string Path, string Text, string From)[] lines)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", slots);
        var seed = new TranslationRowSeed(Factory.Services);
        await seed.SettingsAsync(deck, true, "en", "th");
        await seed.LinesAsync(deck, 1, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = lines.ToDictionary(l => l.Path, l => (l.Text, l.From)),
        });
        return deck;
    }

    private Task<SlideWorks.WebApi.Features.TranslationEngine.TranslationContext> BuildAsync(string deck, int slide, string from, string to, IReadOnlyList<string> recent)
        => Factory.Services.GetRequiredService<ICaptionContextBuilder>().BuildAsync(deck, slide, from, to, recent, CancellationToken.None);
}
