using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// The real number of a guess (SW-10 C6) through the slide tools, the presenter's routes and the guests'. The app is shared
// by the fixture, so each test seeds its own deck.
[TestFixture]
[CancelAfter(60000)]
public class GuessAnswerTests : PollTestFixture
{
    private const string QUOTE = """{"quote":"Keep","attribution":"Sam Rivera"}""";

    private const string POLL = """{"question":"Ship it?","options":["Yes","No"]}""";

    [Test]
    public async Task Update_WhenAGuessBecomesAPlainSlideAndThenAPoll_ShouldDropTheRealNumber()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT);
        await Rows.SettingsAsync(question.Slide.SlideId, PollSettings.Default with { Answer = 137 });
        (await ControlAsync(question)).GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(137);
        await Rows.CloseAsync(question.Round.Id, 0);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        await EditAsync(agent, question, "quote", QUOTE);
        await EditAsync(agent, question, "poll", POLL);

        var settings = (await ControlAsync(question)).GetProperty("settings");
        settings.GetProperty("results").GetString().ShouldBe("live");
        settings.TryGetProperty("answer", out _).ShouldBeFalse();
    }

    private Task<JsonElement> ControlAsync(SeededQuestion question)
        => Client.GetFromJsonAsync<JsonElement>($"/api/decks/{question.Slide.DeckId}/polls/{question.Slide.Slide}");

    private static async Task EditAsync(McpTestClient agent, SeededQuestion question, string layout, string slots)
    {
        var revision = (await SlideCalls.SlidesAsync(agent, question.Slide.DeckId))[question.Slide.Slide - 1].GetProperty("revision").GetInt64();
        await SlideCalls.UpdateAsync(agent, question.Slide.DeckId, question.Slide.Slide, revision, slots, layout);
    }
}
