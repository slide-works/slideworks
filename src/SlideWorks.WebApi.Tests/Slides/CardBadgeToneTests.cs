using System.Text.Json;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Slides;

// A card's badgeTone: the four tones are stored, another is refused, and a card may leave it out.
[TestFixture]
public class CardBadgeToneTests : ApiTestFixture
{
    private const string CARD = """{"badge":"Owner","title":"One","text":"First."}""";

    [TestCase("good")]
    [TestCase("warn")]
    [TestCase("bad")]
    [TestCase("info")]
    public async Task AddSlide_WhenBadgeToneIsKnown_ShouldStoreIt(string tone)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await Decks.DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse($$"""{"headline":"Why","cards":[{"title":"One","text":"First.","badge":"Owner","badgeTone":"{{tone}}"}]}""");

        await SlideCalls.OkAsync(agent, "add_slide", new { deck, layout = "cards", slots = slots.RootElement });

        var stored = (await SlideCalls.SlidesAsync(agent, deck)).Single().GetProperty("slots").GetProperty("cards")[0];
        stored.GetProperty("badgeTone").GetString().ShouldBe(tone);
    }

    [Test]
    public async Task AddSlide_WhenBadgeToneIsUnknown_ShouldRefuseIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await Decks.DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse("""{"headline":"Why","cards":[{"title":"One","text":"First.","badgeTone":"purple"}]}""");

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "cards", slots = slots.RootElement });

        error.ShouldContain("badgeTone");
    }

    [Test]
    public async Task AddSlide_WhenBadgeToneIsLeftOut_ShouldAcceptTheCard()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await Decks.DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse($$"""{"headline":"Why","cards":[{{CARD}}]}""");

        await SlideCalls.OkAsync(agent, "add_slide", new { deck, layout = "cards", slots = slots.RootElement });

        var stored = (await SlideCalls.SlidesAsync(agent, deck)).Single().GetProperty("slots").GetProperty("cards")[0];
        stored.TryGetProperty("badgeTone", out _).ShouldBeFalse();
    }
}
