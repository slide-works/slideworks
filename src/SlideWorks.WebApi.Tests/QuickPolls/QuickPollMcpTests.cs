using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// get_poll_results and quick polls (SW-619 C10), over the wire. The seeded deck is a quote slide (1), where the quick polls
// are asked, and a poll slide (2).
[TestFixture]
[CancelAfter(60000)]
public class QuickPollMcpTests : QuickPollKeepingFixture
{
    private const int POLL_SLIDE = 2;

    [Test]
    public async Task GetPollResults_WhenASlideHadQuickPolls_ShouldListThem()
    {
        var deck = await LiveDeckAsync();
        var first = await AskedAsync(deck, values: [0, 0, 1]);
        var second = await AskedAsync(deck, QuickPreset.Rating, "How sure are you?", values: [3, 4]);
        await AskedAsync(deck, question: "On the poll slide?", slide: POLL_SLIDE);

        var result = await ResultsAsync(new { deck = deck.DeckId, slide = SLIDE });

        result.EnumerateObject().Select(p => p.Name).ShouldBe(["question", "options", "sessions", "quickPolls"]);
        result.GetProperty("question").GetString().ShouldBe("");
        result.GetProperty("options").GetArrayLength().ShouldBe(0);
        result.GetProperty("sessions").GetArrayLength().ShouldBe(0);
        var polls = Polls(result);
        polls.Select(Id).ShouldBe([first.Id.ToString(), second.Id.ToString()]);
        polls.Select(p => p.GetProperty("preset").GetString()).ShouldBe(["yesNo", "rating"]);
        polls.Select(p => p.GetProperty("askedOn").GetInt32()).ShouldBe([SLIDE, SLIDE]);
        Counts(Rounds(polls[0]).Single()).ShouldBe([2, 1]);
        var rating = Rounds(polls[1]).Single();
        rating.GetProperty("type").GetString().ShouldBe("scales");
        rating.GetProperty("results").GetProperty("rows")[0].GetProperty("average").GetDouble().ShouldBe(3.5);
    }

    [Test]
    public async Task GetPollResults_WhenNoSlideIsGiven_ShouldListTheDecksQuickPolls()
    {
        var deck = await LiveDeckAsync();
        var first = await AskedAsync(deck, slide: POLL_SLIDE);
        await EndTalkAsync(deck.DeckId);
        Clock.Advance(TimeSpan.FromHours(1));
        var later = deck with { SessionId = await GoLiveAsync(deck.DeckId) };
        var second = await AskedAsync(later, QuickPreset.Number, question: null, values: [10, 38, 90]);
        var other = await LiveDeckAsync();
        await AskedAsync(other);

        var result = await ResultsAsync(new { deck = deck.DeckId });

        result.EnumerateObject().Select(p => p.Name).ShouldBe(["quickPolls"]);
        var polls = Polls(result);
        polls.Select(Id).ShouldBe([first.Id.ToString(), second.Id.ToString()]);
        polls.Select(p => p.GetProperty("askedOn").GetInt32()).ShouldBe([POLL_SLIDE, SLIDE]);
        polls[1].GetProperty("question").GetString().ShouldBe("");
        polls[1].GetProperty("options").GetArrayLength().ShouldBe(0);
        var number = Rounds(polls[1]).Single().GetProperty("results");
        number.GetProperty("type").GetString().ShouldBe("guess");
        number.GetProperty("middle").GetInt32().ShouldBe(38);
    }

    [Test]
    public async Task GetPollResults_WhenTheDeckHadNoQuickPoll_ShouldGiveAnEmptyList()
    {
        var deck = await LiveDeckAsync();

        var result = await ResultsAsync(new { deck = deck.DeckId });

        result.GetProperty("quickPolls").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task GetPollResults_WhenNobodyAnsweredAQuickPoll_ShouldLeaveItOut()
    {
        var deck = await LiveDeckAsync();
        var answered = await AskedAsync(deck);
        await AskedAsync(deck, question: "Nobody?", values: []);
        // Only an open round, with an answer: not kept until a closed round has one.
        var open = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, question: "Still open?");
        await Rows.AnswerAsync((await Quick.RoundAsync(open.Id)).Id, "guest-0", 0);

        Polls(await ResultsAsync(new { deck = deck.DeckId })).Select(Id).ShouldBe([answered.Id.ToString()]);
        Polls(await ResultsAsync(new { deck = deck.DeckId, slide = SLIDE })).Select(Id).ShouldBe([answered.Id.ToString()]);
    }

    // With nothing kept on it, a slide that isn't a poll is refused as before.
    [Test]
    public async Task GetPollResults_WhenTheSlidesOnlyQuickPollIsNotKept_ShouldRefuseTheSlide()
    {
        var deck = await LiveDeckAsync();
        await AskedAsync(deck, values: []);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        (await SlideCalls.ErrorAsync(agent, "get_poll_results", new { deck = deck.DeckId, slide = SLIDE })).ShouldBe("slide: slide 1 is not a poll");
    }

    [Test]
    public async Task GetPollResults_WhenTheSlideHasItsOwnPoll_ShouldAnswerAsBefore()
    {
        var deck = await LiveDeckAsync();
        await AskedAsync(deck);
        var round = await Rows.RoundAsync(deck.SlideId, deck.SessionId);
        await Rows.AnswerAsync(round.Id, "own-guest", 1);
        await Rows.CloseAsync(round.Id, joinedAtClose: 2);

        var result = await ResultsAsync(new { deck = deck.DeckId, slide = POLL_SLIDE });

        result.EnumerateObject().Select(p => p.Name).ShouldBe(["question", "options", "sessions"]);
        result.GetProperty("question").GetString().ShouldBe(PollSeed.QUESTION);
        Counts(result.GetProperty("sessions")[0].GetProperty("rounds")[0]).ShouldBe([0, 1, 0]);
    }

    [Test]
    public async Task GetPollResults_WhenAPollSlideAlsoHadAQuickPoll_ShouldGiveBoth()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck, slide: POLL_SLIDE);

        var result = await ResultsAsync(new { deck = deck.DeckId, slide = POLL_SLIDE });

        result.GetProperty("question").GetString().ShouldBe(PollSeed.QUESTION);
        Polls(result).Select(Id).ShouldBe([quick.Id.ToString()]);
    }

    [Test]
    public async Task GetPollResults_WhenTheSlideBecameAQuiz_ShouldStillListItsQuickPolls()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await new QuizRowSeed(Factory.Services).QuizAsync(quick.AskedOnSlideId);

        var result = await ResultsAsync(new { deck = deck.DeckId, slide = SLIDE });

        result.TryGetProperty("resultsPage", out _).ShouldBeTrue();
        Polls(result).Select(Id).ShouldBe([quick.Id.ToString()]);
    }

    [Test]
    public async Task GetPollResults_WhenTheAskedOnSlideWasDeleted_ShouldFindItWithoutASlide()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck, slide: POLL_SLIDE);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "delete_slide", new { deck = deck.DeckId, slide = POLL_SLIDE });

        var result = await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = deck.DeckId });

        var poll = Polls(result).ShouldHaveSingleItem();
        Id(poll).ShouldBe(quick.Id.ToString());
        poll.GetProperty("askedOn").GetInt32().ShouldBe(POLL_SLIDE);
    }

    [Test]
    public async Task GetPollResults_WhenASlideWasAddedBeforeTheAskedOnOne_ShouldGiveItsNumberNow()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SlideCalls.OkAsync(agent, "move_slide", new { deck = deck.DeckId, slide = POLL_SLIDE, to = SLIDE });

        var poll = Polls(await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = deck.DeckId, slide = POLL_SLIDE })).ShouldHaveSingleItem();

        Id(poll).ShouldBe(quick.Id.ToString());
        poll.GetProperty("askedOn").GetInt32().ShouldBe(POLL_SLIDE);
    }

    [Test]
    public async Task GetPollResults_WhenARoundHadNoAnswers_ShouldListItWithTheOthers()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE);
        await RoundWithAsync(quick, 0);
        await RoundWithAsync(quick);

        var rounds = Rounds(Polls(await ResultsAsync(new { deck = deck.DeckId })).ShouldHaveSingleItem());

        rounds.Select(r => r.GetProperty("number").GetInt32()).ShouldBe([1, 2]);
        rounds.Select(r => r.GetProperty("answered").GetInt32()).ShouldBe([1, 0]);
    }

    [Test]
    public async Task GetPollResults_WhenAQuickPollIsOpenAgain_ShouldReadThatRoundAsOpen()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE);
        await RoundWithAsync(quick, 0);
        var open = await Quick.RoundAsync(quick.Id);
        await Rows.AnswerAsync(open.Id, "guest-0", 1);

        var rounds = Rounds(Polls(await ResultsAsync(new { deck = deck.DeckId })).ShouldHaveSingleItem());

        rounds.Select(r => r.GetProperty("open").GetBoolean()).ShouldBe([false, true]);
        Counts(rounds[1]).ShouldBe([0, 1]);
    }

    [Test]
    public async Task GetPollResults_WhenQuickPollsWereAnswered_ShouldNeverNameAGuest()
    {
        var deck = await LiveDeckAsync();
        var rating = await AskedAsync(deck, QuickPreset.Rating, values: [3, 4]);
        var number = await AskedAsync(deck, QuickPreset.Number, values: [10, 38, 90]);
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE);
        var closed = await Quick.RoundAsync(quick.Id);
        await Rows.AnswerAsync(closed.Id, "guest-aaaa1111", 0);
        await Quick.CloseAsync(closed.Id);
        await Rows.AnswerAsync((await Quick.RoundAsync(quick.Id)).Id, "guest-bbbb2222", 1);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        foreach (var arguments in new object[] { new { deck = deck.DeckId }, new { deck = deck.DeckId, slide = SLIDE } })
        {
            var raw = McpWire.TextOf(await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_poll_results", JsonSerializer.Serialize(arguments)));

            raw.ShouldContain(quick.Id.ToString());
            raw.ShouldContain(rating.Id.ToString());
            raw.ShouldContain(number.Id.ToString());
            raw.ShouldContain("average");
            raw.ShouldContain("middle");
            raw.ShouldNotContain("guest");
            raw.ShouldNotContain("picks");
            raw.ShouldNotContain("guesses");
            raw.ShouldNotContain("values");
        }
    }

    [Test]
    public async Task GetPollResults_WhenNoSlideIsGivenByOneWhoCannotEditTheDeck_ShouldRefuseAsNotFound()
    {
        var deck = await LiveDeckAsync();
        var quick = await AskedAsync(deck);
        Polls(await ResultsAsync(new { deck = deck.DeckId })).Select(Id).ShouldBe([quick.Id.ToString()]);
        await SharingApi.PutOkAsync(Client, deck.DeckId, "link");
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);

        (await SlideCalls.ErrorAsync(alex, "get_poll_results", new { deck = deck.DeckId })).ShouldBe("Deck not found");
    }

    // The answers of the samples, over the raw MCP call: a slide left out and a null one are the same.
    [Test]
    public async Task GetPollResults_WhenReadOverTheWire_ShouldMatchItsSamples()
    {
        var deck = await LiveDeckAsync();
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, question: QUESTION);
        var round = await Quick.RoundAsync(quick.Id);
        for (var i = 0; i < 38; i++)
        {
            await Rows.AnswerAsync(round.Id, $"guest-{i}", i < 26 ? 0 : 1);
        }
        await Quick.CloseAsync(round.Id, joinedAtClose: 40);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var leftOut = await RawAsync(agent, new JsonObject { ["deck"] = deck.DeckId });
        var asNull = await RawAsync(agent, new JsonObject { ["deck"] = deck.DeckId, ["slide"] = null });
        var onSlide = await RawAsync(agent, new JsonObject { ["deck"] = deck.DeckId, ["slide"] = SLIDE });

        JsonNode.DeepEquals(leftOut, Sample("deck", quick, leftOut)).ShouldBeTrue(leftOut.ToJsonString());
        JsonNode.DeepEquals(asNull, Sample("deck", quick, asNull)).ShouldBeTrue(asNull.ToJsonString());
        JsonNode.DeepEquals(onSlide, Sample("slideWithoutPoll", quick, onSlide)).ShouldBeTrue(onSlide.ToJsonString());
    }

    // That results sample, with this quick poll's id, slide number and time in place of its own. The answer's time is
    // checked against the row and then taken as written.
    private static JsonNode Sample(string name, QuickPoll quick, JsonNode answer)
    {
        var file = JsonNode.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "quick-polls.json")))!;
        var sample = file["results"]![name]!;
        var expected = sample["quickPolls"]![0]!.AsObject();
        var started = answer["quickPolls"]![0]!["startedAt"]!;
        started.GetValue<DateTimeOffset>().ShouldBe(quick.StartedAt);
        expected["id"] = quick.Id.ToString();
        expected["askedOn"] = SLIDE;
        expected["startedAt"] = started.DeepClone();
        return sample;
    }

    private async Task<JsonNode> RawAsync(McpTestClient agent, JsonObject arguments)
    {
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_poll_results", arguments.ToJsonString());
        return JsonNode.Parse(McpWire.TextOf(result))!;
    }

    private async Task<JsonElement> ResultsAsync(object arguments)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await SlideCalls.OkAsync(agent, "get_poll_results", arguments);
    }

    private static List<JsonElement> Polls(JsonElement result) => result.GetProperty("quickPolls").EnumerateArray().ToList();

    private static List<JsonElement> Rounds(JsonElement poll) => poll.GetProperty("rounds").EnumerateArray().ToList();

    private static string? Id(JsonElement poll) => poll.GetProperty("id").GetString();

    private static IEnumerable<int> Counts(JsonElement round) => round.GetProperty("counts").EnumerateArray().Select(c => c.GetInt32());
}
