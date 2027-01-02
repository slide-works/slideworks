using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The slides of a deck as the results read them (SW-12 K4).
[TestFixture]
public class ResultSlidesTests : ApiTestFixture
{
    [Test]
    public async Task Slides_WhenSomeAreDeleted_ShouldGiveThemWithoutANumber()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddQuoteAsync(agent, deck, "Small batches ship sooner");
        await PollAsync(agent, deck, "First?");
        await PollAsync(agent, deck, "Second?");
        var (isError, _) = await agent.CallToolAsync("delete_slide", new { deck, slide = 2 });

        var slides = await ReadAsync(deck);

        isError.ShouldBeFalse();
        slides.Count.ShouldBe(3);
        slides.Where(s => s.Number is null).Select(s => s.Question).ShouldBe(["First?"]);
        slides.Where(s => s.Number is not null).OrderBy(s => s.Number).Select(s => (s.Number, s.Layout, s.Question))
            .ShouldBe([(1, "quote", ""), (2, "poll", "Second?")]);
    }

    [Test]
    public async Task Slides_WhenALayoutHasNoQuestion_ShouldGiveAnEmptyOne()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await PollAsync(agent, deck, "First?");
        var before = await ReadAsync(deck);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Slides.Where(s => s.DeckId == deck).ExecuteUpdateAsync(s => s.SetProperty(x => x.Layout, "bullets"));
        }

        var after = await ReadAsync(deck);

        before.Single().Question.ShouldBe("First?");
        after.Single().Question.ShouldBe("");
        after.Single().SlotsJson.ShouldContain("First?");
    }

    private static Task PollAsync(McpTestClient agent, string deck, string question)
        => DeckSeed.AddSlideAsync(agent, deck, "poll", JsonSerializer.Serialize(new { question, options = new[] { "Yes", "No" } }));

    private async Task<IReadOnlyList<ResultSlide>> ReadAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ResultSlides>().ReadAsync(deck);
    }
}
