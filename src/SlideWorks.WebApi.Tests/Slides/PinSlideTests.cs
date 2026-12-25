using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Slides;

// The pin slide's picture follows the rules of every image slot (SW-10).
[TestFixture]
public class PinSlideTests : ApiTestFixture
{
    [Test]
    public async Task AddSlide_WhenTheImageIsUnknown_ShouldBeRefused()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = new { question = "Where do you lose the most time?", image = new { image = "no-such-image", alt = "A story map" } };

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "pin", slots });

        error.ShouldBe("pin.image: unknown image no-such-image");
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }
}
