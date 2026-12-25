using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// The settings a question slide gets and may be given (SW-10 C4), through the agent's tools.
[TestFixture]
[CancelAfter(60000)]
public class QuestionSlideTests : ApiTestFixture
{
    private const string RANKING = """{"question":"What should we fix first?","items":["Slow builds","Flaky tests","Old docs"]}""";

    private const string POINTS = """{"question":"Where should the next month go?","options":["Speed","Tests","Docs"]}""";

    private const string POLL = """{"question":"Which part should we cut?","options":["The intro","The demo","The recap"]}""";

    [TestCase("scales")]
    [TestCase("ranking")]
    [TestCase("points")]
    public async Task AddSlide_WhenAQuestion_ShouldStartLiveAndOnArrival(string layout)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var added = await AddAsync(agent, deck, layout, SlotsOf(layout));

        var poll = added.GetProperty("poll");
        poll.GetProperty("results").GetString().ShouldBe("live");
        poll.GetProperty("opens").GetString().ShouldBe("onArrival");
        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default);
    }

    [Test]
    public async Task AddSlide_WhenScales_ShouldStartLiveAndOnArrival()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        await AddAsync(agent, deck, "scales", LiveQuestion.Scales());

        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default with { Results = PollResults.Live, Opens = PollOpens.OnArrival });
    }

    [Test]
    public async Task AddSlide_WhenResultsAndOpensAreGiven_ShouldStoreThem()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        await AddAsync(agent, deck, "ranking", RANKING, new { results = "afterClose", opens = "manual" });

        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default with { Results = PollResults.AfterClose, Opens = PollOpens.Manual });
    }

    [TestCase("""{"pick":"upTo"}""", "poll.pick: only on a poll slide")]
    [TestCase("""{"max":2}""", "poll.max: only on a poll slide")]
    [TestCase("""{"correct":1}""", "poll.correct: only on a poll slide")]
    [TestCase("""{"answers":"text"}""", "poll.answers: only on a poll slide")]
    [TestCase("""{"answer":3}""", "answer: only on a guess slide")]
    [TestCase("""{"colour":"red"}""", "poll.colour: unknown field")]
    public async Task AddSlide_WhenPollPickIsGiven_ShouldNameTheField(string poll, string expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var given = JsonDocument.Parse(poll);
        using var slots = JsonDocument.Parse(LiveQuestion.Scales());

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "scales", slots = slots.RootElement, poll = given.RootElement });

        error.ShouldBe(expected);
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlides_WhenOneQuestionIsRefused_ShouldStoreTheOthersWithTheirSettings()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var scales = JsonDocument.Parse(LiveQuestion.Scales());
        using var ranking = JsonDocument.Parse(RANKING);

        var added = await SlideCalls.OkAsync(agent, "add_slides", new
        {
            deck,
            slides = new object[]
            {
                new { layout = "scales", slots = scales.RootElement, poll = new { pick = "one" } },
                new { layout = "ranking", slots = ranking.RootElement, poll = new { opens = "manual" } },
            },
        });

        var results = added.GetProperty("slides").EnumerateArray().ToList();
        results[0].GetProperty("error").GetString().ShouldBe("poll.pick: only on a poll slide");
        results[1].GetProperty("poll").GetProperty("opens").GetString().ShouldBe("manual");
        (await SlideCalls.SlidesAsync(agent, deck)).Single().GetProperty("layout").GetString().ShouldBe("ranking");
        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default with { Opens = PollOpens.Manual });
    }

    [Test]
    public async Task UpdatePoll_WhenAQuestion_ShouldChangeResultsAndOpens()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddAsync(agent, deck, "points", POINTS);

        var result = await SlideCalls.OkAsync(agent, "update_poll", new { deck, slide = 1, results = "afterAnswer", opens = "manual" });

        result.GetProperty("results").GetString().ShouldBe("afterAnswer");
        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default with { Results = PollResults.AfterAnswer, Opens = PollOpens.Manual });
    }

    [TestCase("""{"pick":"upTo"}""", "pick: only on a poll slide")]
    [TestCase("""{"max":2}""", "max: only on a poll slide")]
    [TestCase("""{"correct":0}""", "correct: only on a poll slide")]
    [TestCase("""{"answers":"cloud"}""", "answers: only on a poll slide")]
    public async Task UpdatePoll_WhenAPollOnlySettingOnAQuestion_ShouldNameItAndChangeNothing(string change, string expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddAsync(agent, deck, "points", POINTS);
        using var given = JsonDocument.Parse(change);
        var args = given.RootElement.EnumerateObject().ToDictionary(p => p.Name, p => (object)p.Value);
        args["deck"] = deck;
        args["slide"] = 1;
        args["opens"] = "manual";

        var error = await SlideCalls.ErrorAsync(agent, "update_poll", args);

        error.ShouldBe(expected);
        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default);
    }

    [Test]
    public async Task AddPollOption_WhenAQuestion_ShouldBeRefused()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddAsync(agent, deck, "points", POINTS);

        var error = await SlideCalls.ErrorAsync(agent, "add_poll_option", new { deck, slide = 1, text = "Hiring" });

        error.ShouldBe("slide: slide 1 is not a poll; change its slots with update_slide");
        (await SlideCalls.SlidesAsync(agent, deck))[0].GetProperty("slots").GetProperty("options").GetArrayLength().ShouldBe(3);
    }

    // A slide that stops being a poll keeps its row, so what only a poll has is dropped when it becomes a question.
    [Test]
    public async Task Update_WhenAPollBecomesAQuoteAndThenScales_ShouldDropThePollsSettings()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await AddAsync(agent, deck, "poll", POLL, new { pick = "upTo", max = 2, correct = 1, results = "afterClose", opens = "manual" });
        var quote = await SlideCalls.UpdateAsync(agent, deck, 1, 1, """{"quote":"Keep","attribution":"Sam Rivera"}""", "quote");

        await SlideCalls.UpdateAsync(agent, deck, 1, quote.GetProperty("revision").GetInt64(), LiveQuestion.Scales(), "scales");

        (await SettingsAsync(deck)).ShouldBe(PollSettings.Default with { Opens = PollOpens.Manual });
    }

    private static string SlotsOf(string layout) => layout switch
    {
        "ranking" => RANKING,
        "points" => POINTS,
        _ => LiveQuestion.Scales(),
    };

    private static async Task<JsonElement> AddAsync(McpTestClient agent, string deck, string layout, string slotsJson, object? poll = null)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        object args = poll is null ? new { deck, layout, slots = slots.RootElement } : new { deck, layout, slots = slots.RootElement, poll };
        return await SlideCalls.OkAsync(agent, "add_slide", args);
    }

    private async Task<PollSettings> SettingsAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.Polls.AsNoTracking().SingleAsync(p => p.DeckId == deck)).ToSettings();
    }
}
