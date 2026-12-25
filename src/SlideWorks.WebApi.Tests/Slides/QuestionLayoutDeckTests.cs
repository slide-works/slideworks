using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Slides;

// The question layouts through add_slide and the deck page: each is allowed in the default template and listed by its
// question.
[TestFixture]
public class QuestionLayoutDeckTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenQuestionSlides_ShouldListEachByItsQuestion()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "scales", """{ "question": "How ready are we?", "statements": ["We ship weekly"] }""");
        await DeckSeed.AddSlideAsync(agent, deck, "ranking", """{ "question": "What should we fix first?", "items": ["Builds", "Tests", "Docs"] }""");
        await DeckSeed.AddSlideAsync(agent, deck, "points", """{ "question": "Where should the time go?", "options": ["Builds", "Tests"] }""");

        using var page = JsonDocument.Parse(await Client.GetStringAsync($"/api/decks/{deck}"));

        page.RootElement.GetProperty("slides").EnumerateArray().Select(s => s.GetProperty("headline").GetString())
            .ShouldBe(["How ready are we?", "What should we fix first?", "Where should the time go?"]);
    }
}
