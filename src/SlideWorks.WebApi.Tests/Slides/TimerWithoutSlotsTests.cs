using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Slides;

// A slide on the timer layout with another layout's slots: one made on a template's own `timer` layout, before the app had
// the timer. Its owner must be able to move, change and delete it.
[TestFixture]
[CancelAfter(60000)]
public class TimerWithoutSlotsTests : ApiTestFixture
{
    private const string BULLETS = """{"headline":"Keep","items":["One","Two"]}""";

    [Test]
    public async Task UpdateSlide_WhenATimerSlideHasOtherSlots_ShouldChangeIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await OtherSlotsAsync(agent);

        var result = await SlideCalls.UpdateAsync(agent, deck, 2, revision, BULLETS, "bullets");

        result.GetProperty("revision").GetInt64().ShouldBeGreaterThan(revision);
        (await SlideCalls.SlidesAsync(agent, deck))[1].GetProperty("layout").GetString().ShouldBe("bullets");
    }

    [TestCase("move_slide")]
    [TestCase("delete_slide")]
    public async Task MoveAndDelete_WhenATimerSlideHasOtherSlots_ShouldWork(string tool)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, _) = await OtherSlotsAsync(agent);

        object arguments = tool == "move_slide" ? new { deck, slide = 2, to = 1 } : new { deck, slide = 2 };

        var result = await SlideCalls.OkAsync(agent, tool, arguments);

        result.GetProperty("revision").GetInt64().ShouldBePositive();
    }

    // Database write: no route stores other slots under a built-in layout's name.
    private async Task<(string Deck, long Revision)> OtherSlotsAsync(McpTestClient agent)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "join", """{ "kicker": "Scan me" }""");
        await DeckSeed.AddSlideAsync(agent, deck, "join", """{ "kicker": "Scan me" }""");
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var slide = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 1);
            slide.Layout = "timer";
            slide.SlotsJson = """{"title":"An old layout's own slot"}""";
            await db.SaveChangesAsync();
        }

        var revision = (await SlideCalls.SlidesAsync(agent, deck))[1].GetProperty("revision").GetInt64();
        return (deck, revision);
    }
}
