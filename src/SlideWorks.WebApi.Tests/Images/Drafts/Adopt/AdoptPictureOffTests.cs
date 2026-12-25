using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// With server previews off the slide tools ask the database nothing they didn't before. Apart from AdoptPictureTests,
// which needs Postgres and a host with the setting on.
public class AdoptPictureOffTests : ApiTestFixture
{
    private readonly SqlCommandCounter _counter = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => _counter.AddTo;

    [Test]
    public async Task AddSlide_WhenOff_ShouldRunNoExtraQuery()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var image = await ImageSeed.UploadAsync(agent, Factory, deck, ImageSeed.Bytes("image/png"));
        var slots = new { headline = "The board", image = new { image, alt = "A taskboard" } };

        // One command reads DeckImages for each slide: the check that the image is the deck's.
        _counter.Reset();
        await SlideCalls.OkAsync(agent, "add_slide", new { deck, layout = "image", slots });
        ImageReads().ShouldBe(1);

        _counter.Reset();
        await SlideCalls.OkAsync(agent, "add_slides", new { deck, slides = new[] { new { layout = "image", slots } } });
        ImageReads().ShouldBe(1);

        var revision = (await SlideCalls.SlidesAsync(agent, deck))[0].GetProperty("revision").GetInt64();
        _counter.Reset();
        await SlideCalls.OkAsync(agent, "update_slide", new { deck, slide = 1, revision, slots });
        ImageReads().ShouldBe(1);

        _counter.Reset();
        await SlideCalls.OkAsync(agent, "validate_slide", new { deck, layout = "image", slots });
        ImageReads().ShouldBe(1);
    }

    private int ImageReads() => _counter.Texts.Count(sql => sql.Contains("DeckImages", StringComparison.Ordinal));
}
