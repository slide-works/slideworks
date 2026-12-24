using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// The poll tools on a question slide (SW-10 C10), read off the raw wire. Rounds and answers are seeded into the rows, and
// every expected number is worked out by hand.
[TestFixture]
[CancelAfter(60000)]
public class QuestionResultsTests : PollTestFixture
{
    private static readonly string[] ROUND_KEYS = ["number", "open", "options", "answered", "joined", "rate", "counts"];

    [SetUp]
    public void NewMinute() => Clock.Advance(TimeSpan.FromMinutes(2));

    [Test]
    public async Task GetPollResults_WhenScalesRoundClosed_ShouldReturnItsAverages()
    {
        var question = await SeedScalesAsync();
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 5, 2);
        await Rows.ValuesAsync(question.Round.Id, "guest-b", 4, 2);
        await Rows.ValuesAsync(question.Round.Id, "guest-c", 4, 3);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 4);

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        Keys(round).ShouldBe([.. ROUND_KEYS, "type", "settings", "results"], ignoreOrder: true);
        round.GetProperty("type").GetString().ShouldBe("scales");
        round.GetProperty("open").GetBoolean().ShouldBeFalse();
        Texts(round).ShouldBe(QuestionSeed.STATEMENTS);
        round.GetProperty("answered").GetInt32().ShouldBe(3);
        round.GetProperty("counts").GetArrayLength().ShouldBe(0);
        round.GetProperty("results").GetRawText().ShouldBe(
            """{"type":"scales","rows":[{"average":4.3,"counts":[0,0,0,2,1]},{"average":2.3,"counts":[0,2,1,0,0]}]}""");
    }

    [Test]
    public async Task GetPollResults_WhenScalesRoundOpen_ShouldCountLiveOnlyWhatFitsTheSlide()
    {
        var question = await SeedScalesAsync();
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 2, 5);
        await Rows.ValuesAsync(question.Round.Id, "guest-b", 3, 4);
        // Left from a slide with another statement and a longer scale.
        await Rows.ValuesAsync(question.Round.Id, "guest-c", 1, 1, 1);
        await Rows.ValuesAsync(question.Round.Id, "guest-d", 9, 1);

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        round.GetProperty("open").GetBoolean().ShouldBeTrue();
        round.GetProperty("type").GetString().ShouldBe("scales");
        round.GetProperty("answered").GetInt32().ShouldBe(2);
        round.GetProperty("results").GetRawText().ShouldBe(
            """{"type":"scales","rows":[{"average":2.5,"counts":[0,1,1,0,0]},{"average":4.5,"counts":[0,0,0,1,1]}]}""");
    }

    [Test]
    public async Task GetPollResults_WhenTheSlideWasAPollBefore_ShouldKeepBothRounds()
    {
        var poll = await SeedPollAsync();
        var first = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(first.Id, "guest-a", 1);
        await Rows.CloseAsync(first.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(poll.SlideId, ScalesQuestion.LAYOUT, QuestionSeed.SCALES);
        var second = await Rows.RoundAsync(poll.SlideId, poll.SessionId, number: 2);
        await Rows.ValuesAsync(second.Id, "guest-a", 5, 1);
        await Rows.CloseAsync(second.Id, joinedAtClose: 1);

        var rounds = await RoundsAsync(poll);

        rounds.Count.ShouldBe(2);
        Keys(rounds[0]).ShouldBe(ROUND_KEYS, ignoreOrder: true);
        Texts(rounds[0]).ShouldBe(PollSeed.OPTIONS);
        rounds[0].GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([0, 1, 0]);
        Texts(rounds[1]).ShouldBe(QuestionSeed.STATEMENTS);
        rounds[1].GetProperty("type").GetString().ShouldBe("scales");
    }

    [Test]
    public async Task GetPollResults_WhenTheSlideWasAnotherQuestionBefore_ShouldKeepThatTypesTextsAndResults()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, RankingQuestion.LAYOUT);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 2, 0, 1);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(question.Slide.SlideId, ScalesQuestion.LAYOUT, QuestionSeed.SCALES);

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        round.GetProperty("type").GetString().ShouldBe("ranking");
        Texts(round).ShouldBe(["Slow builds", "Flaky tests", "Old docs"]);
        round.GetProperty("results").GetProperty("order").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([2, 0, 1]);
    }

    [Test]
    public async Task GetPollResults_WhenTheScaleChangedSinceTheRound_ShouldSayWhatTheRoundRanWith()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, slotsJson: ScaleSlots(0, 5));
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 0, 5);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1);
        await Rows.LayoutAsync(question.Slide.SlideId, ScalesQuestion.LAYOUT, ScaleSlots(1, 6));

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        round.GetProperty("settings").GetRawText().ShouldBe("""{"min":0,"max":5}""");
    }

    [Test]
    public async Task GetPollResults_WhenTheRoundIsOpen_ShouldSayWhatItRunsWith()
    {
        var question = await SeedScalesAsync();

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        round.GetProperty("settings").GetRawText().ShouldBe("""{"min":1,"max":5}""");
    }

    [TestCase(RankingQuestion.LAYOUT, """{ "question": "Q", "items": ["A", "B", "C"] }""", """{"find":"order"}""")]
    [TestCase(RankingQuestion.LAYOUT, """{ "question": "Q", "items": ["A", "B", "C"], "find": "winner" }""", """{"find":"winner"}""")]
    [TestCase(PointsQuestion.LAYOUT, """{ "question": "Q", "options": ["A", "B", "C"] }""", """{"voting":"points"}""")]
    [TestCase(PointsQuestion.LAYOUT, """{ "question": "Q", "options": ["A", "B", "C"], "voting": "quadratic" }""", """{"voting":"quadratic"}""")]
    public async Task GetPollResults_WhenARankingOrPointsRoundClosed_ShouldSayHowItWasCounted(string layout, string slots, string settings)
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, layout, slots);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 0);

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        round.GetProperty("settings").GetRawText().ShouldBe(settings);
    }

    [TestCase("scales:2")]
    [TestCase("scales:2:one:5")]
    [TestCase("guess:0:100")]
    public async Task GetPollResults_WhenTheShapeCantBeRead_ShouldLeaveTheSettingsOff(string shape)
    {
        var question = await SeedScalesAsync();
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 0);
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.PollRounds.SingleAsync(r => r.Id == question.Round.Id)).Shape = shape;
            await db.SaveChangesAsync();
        }

        var round = (await RoundsAsync(question.Slide)).ShouldHaveSingleItem();

        Keys(round).ShouldNotContain("settings");
        round.GetProperty("results").GetProperty("type").GetString().ShouldBe("scales");
    }

    [Test]
    public async Task GetPollResults_WhenRead_ShouldNotSayWhoAnswered()
    {
        var question = await SeedScalesAsync();
        await Rows.ValuesAsync(question.Round.Id, "secret-guest-a", 5, 2);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1);
        var second = await Rows.RoundAsync(question.Slide.SlideId, question.Slide.SessionId, number: 2);
        await Rows.ValuesAsync(second.Id, "secret-guest-b", 1, 4);

        var text = (await CallAsync("get_poll_results", question.Slide)).GetRawText();

        text.ShouldContain("\"average\":5");
        text.ShouldContain("\"average\":1");
        text.ShouldNotContain("secret-guest");
        text.ShouldNotContain("guestId");
        text.ShouldNotContain("values");
    }

    [Test]
    public async Task OpenPoll_WhenTheSlideIsAQuestion_ShouldReturnItsAskAndEmptyResults()
    {
        var poll = await SeedPollAsync();
        await Rows.LayoutAsync(poll.SlideId, ScalesQuestion.LAYOUT, QuestionSeed.SCALES);

        var view = await CallAsync("open_poll", poll);

        view.GetProperty("phase").GetString().ShouldBe("open");
        view.GetProperty("ask").GetProperty("type").GetString().ShouldBe("scales");
        view.GetProperty("results").GetProperty("rows").GetArrayLength().ShouldBe(2);
        view.GetProperty("counts").GetArrayLength().ShouldBe(0);
    }

    // Polls doesn't write a question's Final.Results when it closes a round yet, so reading the closed round back throws.
    [Test]
    [Ignore("Needs SW-1757: closing a question's round writes its results")]
    public async Task ClosePoll_WhenTheSlideIsAQuestion_ShouldCloseItsRound()
    {
        var question = await SeedScalesAsync();

        var view = await CallAsync("close_poll", question.Slide);

        view.GetProperty("phase").GetString().ShouldBe("closed");
        view.GetProperty("ask").GetProperty("type").GetString().ShouldBe("scales");
        view.GetProperty("results").GetProperty("type").GetString().ShouldBe("scales");
        view.GetProperty("counts").GetArrayLength().ShouldBe(0);
    }

    // The sample scales slide from min to max.
    private static string ScaleSlots(int min, int max)
        => JsonSerializer.Serialize(new { question = QuestionSeed.QUESTION, statements = QuestionSeed.STATEMENTS, min, max });

    private Task<SeededQuestion> SeedScalesAsync() => QuestionSeed.CreateAsync(Factory, Client, SignedInAs);

    // The tool's result text, as it came over the wire.
    private async Task<JsonElement> CallAsync(string tool, SeededPoll slide)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var arguments = JsonSerializer.Serialize(new { deck = slide.DeckId, slide = slide.Slide });
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, arguments);
        var text = McpWire.TextOf(result);
        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(text);
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    // The one session's rounds of get_poll_results.
    private async Task<IReadOnlyList<JsonElement>> RoundsAsync(SeededPoll slide)
        => (await CallAsync("get_poll_results", slide)).GetProperty("sessions").EnumerateArray().ShouldHaveSingleItem()
            .GetProperty("rounds").EnumerateArray().ToList();

    private static List<string> Keys(JsonElement round) => round.EnumerateObject().Select(p => p.Name).ToList();

    private static List<string?> Texts(JsonElement round) => round.GetProperty("options").EnumerateArray().Select(o => o.GetString()).ToList();
}
