using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Tests.Decks;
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

    private static readonly string SCALES = LiveQuestion.Scales();

    [Test]
    public async Task UpdatePoll_WhenTheAnswerIsZero_ShouldKeepIt()
    {
        var question = await CreateAsync(poll: new { results = "live" });
        await using var agent = await AgentAsync();

        var settings = await UpdatePollAsync(agent, question, new { answer = 0 });

        settings.GetProperty("answer").GetInt32().ShouldBe(0);
        (await UpdatePollAsync(agent, question, new { opens = "manual" })).GetProperty("answer").GetInt32().ShouldBe(0);
        (await ControlAsync(question)).GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(0);
    }

    [Test]
    public async Task UpdatePoll_WhenClearAnswer_ShouldRemoveIt()
    {
        var question = await CreateAsync(poll: new { answer = 42 });
        await using var agent = await AgentAsync();
        (await ControlAsync(question)).GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(42);

        var settings = await UpdatePollAsync(agent, question, new { clear_answer = true });

        settings.TryGetProperty("answer", out _).ShouldBeFalse();
        (await ControlAsync(question)).GetProperty("settings").TryGetProperty("answer", out _).ShouldBeFalse();
    }

    [TestCase(501, null, "answer: must be 0 to 500")]
    [TestCase(-1, null, "answer: must be 0 to 500")]
    [TestCase(5, true, "answer: give answer or clear_answer, not both")]
    public async Task UpdatePoll_WhenTheAnswerIsRefused_ShouldChangeNothing(int answer, bool? clear, string message)
    {
        var question = await CreateAsync(poll: new { answer = 42 });
        await using var agent = await AgentAsync();

        var error = await SlideCalls.ErrorAsync(agent, "update_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE, answer, clear_answer = clear, results = "live" });

        error.ShouldBe(message);
        var settings = (await ControlAsync(question)).GetProperty("settings");
        settings.GetProperty("answer").GetInt32().ShouldBe(42);
        settings.GetProperty("results").GetString().ShouldBe("afterClose");
    }

    [TestCase("scales", "answer", 1)]
    [TestCase("scales", "clear_answer", true)]
    [TestCase("poll", "answer", 1)]
    [TestCase("poll", "clear_answer", true)]
    public async Task UpdatePoll_WhenTheSlideIsNoGuess_ShouldRefuseTheAnswer(string layout, string field, object value)
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, layout, layout == "poll" ? POLL : SCALES);
        await using var agent = await AgentAsync();
        var args = new Dictionary<string, object?> { ["deck"] = question.Deck, ["slide"] = LiveQuestion.SLIDE, [field] = value };

        (await SlideCalls.ErrorAsync(agent, "update_poll", args)).ShouldBe($"{field}: only on a guess slide");
    }

    [TestCase("guess", 501, "answer: must be 0 to 500")]
    [TestCase("scales", 3, "answer: only on a guess slide")]
    [TestCase("poll", 1, "answer: only on a guess slide")]
    public async Task AddSlide_WhenTheAnswerIsRefused_ShouldAddNothing(string layout, int answer, string message)
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(layout switch { "guess" => QuestionSeed.GUESS, "poll" => POLL, _ => SCALES });

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout, slots = slots.RootElement, poll = new { answer } });

        error.ShouldBe(message);
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlides_WhenAGuessHasAnAnswer_ShouldStoreItAndReportTheOneThatDoesNot()
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(QuestionSeed.GUESS);
        var slides = new[]
        {
            new { layout = "guess", slots = slots.RootElement, poll = new { answer = 0 } },
            new { layout = "guess", slots = slots.RootElement, poll = new { answer = 501 } },
        };

        var results = (await SlideCalls.OkAsync(agent, "add_slides", new { deck, slides })).GetProperty("slides");

        results[0].GetProperty("poll").GetProperty("answer").GetInt32().ShouldBe(0);
        results[1].GetProperty("error").GetString().ShouldBe("answer: must be 0 to 500");
    }

    [TestCase(0, 41, "slots.highest: answer: must be 0 to 41; change or clear the real number with update_poll first (clear_answer)")]
    [TestCase(43, 500, "slots.lowest: answer: must be 43 to 500; change or clear the real number with update_poll first (clear_answer)")]
    public async Task Update_WhenTheRangeWouldLeaveTheAnswerOutside_ShouldBeRefused(int lowest, int highest, string message)
    {
        var question = await CreateAsync(poll: new { answer = 42 });

        (await question.EditAsync(Range(lowest, highest))).ShouldBe(message);

        (await ControlAsync(question)).GetProperty("ask").GetProperty("highest").GetInt32().ShouldBe(500);
    }

    [Test]
    public async Task Update_WhenTheRangeStillHoldsTheAnswer_ShouldSaveIt()
    {
        var question = await CreateAsync(poll: new { answer = 42 });

        (await question.EditAsync(Range(42, 42 + 1))).ShouldBeNull();

        (await ControlAsync(question)).GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(42);
    }

    [Test]
    public async Task Update_WhenAGuessBecomesAPlainSlideAndThenAPoll_ShouldDropTheRealNumber()
    {
        var question = await CreateAsync(poll: new { answer = 137 });
        (await ControlAsync(question)).GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(137);

        (await question.EditAsync(QUOTE, "quote")).ShouldBeNull();
        (await question.EditAsync(POLL, "poll")).ShouldBeNull();

        var settings = (await ControlAsync(question)).GetProperty("settings");
        settings.GetProperty("results").GetString().ShouldBe("live");
        settings.TryGetProperty("answer", out _).ShouldBeFalse();
    }

    // The whole life of a guess whose real number is 0: the arrival opens it, it closes, the number is shown, a new round
    // hides it again, and ending the session closes the open round.
    [Test]
    public async Task Life_WhenAGuessRunsAndTheSessionEnds_ShouldHideTheNumberAgainInEachNewRound()
    {
        var question = await CreateAsync(poll: new { answer = 0 });
        await using var guest = await JoinAsync(question);
        await question.MoveAsync(LiveQuestion.SLIDE);
        await GuessAsync(guest, question, 7);
        var open = await ViewAsync(guest, question);
        open.GetProperty("activity").TryGetProperty("answer", out _).ShouldBeFalse();
        open.TryGetProperty("guess", out _).ShouldBeFalse();

        await PostAsync(question, "close");
        var closed = await ViewAsync(guest, question);
        closed.GetProperty("activity").TryGetProperty("answer", out _).ShouldBeFalse();
        closed.TryGetProperty("guess", out _).ShouldBeFalse();
        (await ControlAsync(question)).GetProperty("results").GetProperty("middle").GetInt32().ShouldBe(7);

        await PostAsync(question, "answer");
        var shown = await ViewAsync(guest, question);
        shown.GetProperty("activity").GetProperty("answer").GetInt32().ShouldBe(0);
        Standing(shown).ShouldBe((0, 0));

        await PostAsync(question, "round");
        var next = await ViewAsync(guest, question);
        next.GetProperty("activity").GetProperty("number").GetInt32().ShouldBe(2);
        next.GetProperty("activity").TryGetProperty("answer", out _).ShouldBeFalse();
        next.TryGetProperty("guess", out _).ShouldBeFalse();
        await GuessAsync(guest, question, 3);

        (await Client.DeleteAsync($"/api/decks/{question.Deck}/live")).EnsureSuccessStatusCode();

        var rounds = await question.RoundsAsync();
        rounds.Count.ShouldBe(2);
        rounds[1].ClosedAt.ShouldNotBeNull();
        rounds[1].AnswerShownAt.ShouldBeNull();
        rounds[1].Final!.Guesses.ShouldBe([3]);
    }

    // The real number is 100: 90 and 110 are equally far off, 100 is right and 400 is furthest.
    [Test]
    public async Task Guest_WhenTheAnswerIsShown_ShouldLearnHowManyWereFurtherOff()
    {
        var question = await CreateAsync(poll: new { answer = 100 });
        await using var low = await JoinAsync(question);
        await using var high = await JoinAsync(question);
        await using var right = await JoinAsync(question);
        await using var far = await JoinAsync(question);
        await using var silent = await JoinAsync(question);
        await question.MoveAsync(LiveQuestion.SLIDE);
        await GuessAsync(low, question, 90);
        await GuessAsync(high, question, 110);
        await GuessAsync(right, question, 100);
        await GuessAsync(far, question, 400);
        await PostAsync(question, "close");

        await PostAsync(question, "answer");

        Standing(await ViewAsync(right, question)).ShouldBe((3, 3));
        Standing(await ViewAsync(low, question)).ShouldBe((3, 1));
        Standing(await ViewAsync(high, question)).ShouldBe((3, 1));
        Standing(await ViewAsync(far, question)).ShouldBe((3, 0));
        var none = await ViewAsync(silent, question);
        none.GetProperty("activity").GetProperty("answer").GetInt32().ShouldBe(100);
        none.TryGetProperty("guess", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Guest_WhenTheRangeIsAsWideAsItGets_ShouldCompareWithoutOverflow()
    {
        var question = await CreateAsync(Range(0, 1_000_000_000), new { answer = 1_000_000_000 });
        await using var near = await JoinAsync(question);
        await using var far = await JoinAsync(question);
        await question.MoveAsync(LiveQuestion.SLIDE);
        await GuessAsync(near, question, 999_999_999);
        await GuessAsync(far, question, 0);
        await PostAsync(question, "close");

        await PostAsync(question, "answer");

        Standing(await ViewAsync(near, question)).ShouldBe((1, 1));
    }

    // The number changed after the first round showed it: the second round shows the new one, and only once asked to.
    [Test]
    public async Task Guest_WhenTheAnswerChangesBetweenRounds_ShouldSeeTheNewOneOnlyOnceShown()
    {
        var question = await CreateAsync(Range(0, 1), new { answer = 0 });
        await using var guest = await JoinAsync(question);
        await question.MoveAsync(LiveQuestion.SLIDE);
        await GuessAsync(guest, question, 1);
        await PostAsync(question, "close");
        await PostAsync(question, "answer");
        await PostAsync(question, "round");
        await using var agent = await AgentAsync();
        await PostAsync(question, "close");
        await UpdatePollAsync(agent, question, new { answer = 1 });
        (await ViewAsync(guest, question)).GetProperty("activity").TryGetProperty("answer", out _).ShouldBeFalse();

        await PostAsync(question, "answer");

        (await ViewAsync(guest, question)).GetProperty("activity").GetProperty("answer").GetInt32().ShouldBe(1);
    }

    [TestCase("""7""", "poll: an object of results, opens and answer")]
    public async Task AddSlide_WhenAGuesssPollIsNoObject_ShouldNameAnswer(string poll, string message)
    {
        await using var agent = await AgentAsync();
        var deck = await DeckSeed.CreateDeckAsync(agent);
        using var slots = JsonDocument.Parse(QuestionSeed.GUESS);
        using var given = JsonDocument.Parse(poll);

        var error = await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "guess", slots = slots.RootElement, poll = given.RootElement });

        error.ShouldBe(message);
    }

    // As the refusal's text says: clear the number, move the range, set the new one.
    [Test]
    public async Task Update_WhenTheNewRangeDoesNotOverlapTheAnswer_ShouldWorkByClearingItFirst()
    {
        var question = await CreateAsync(Range(0, 100), new { answer = 42 });
        await using var agent = await AgentAsync();

        (await question.EditAsync(Range(1000, 2000))).ShouldBe("slots.lowest: answer: must be 1000 to 2000; change or clear the real number with update_poll first (clear_answer)");
        await UpdatePollAsync(agent, question, new { clear_answer = true });
        (await question.EditAsync(Range(1000, 2000))).ShouldBeNull();
        var settings = await UpdatePollAsync(agent, question, new { answer = 1500 });

        settings.GetProperty("answer").GetInt32().ShouldBe(1500);
    }

    [Test]
    public async Task UpdatePoll_WhenTheSameNumberIsSetAfterItWasShown_ShouldKeepItShown()
    {
        var (question, guest) = await ShownAsync();
        await using var joined = guest;
        await using var agent = await AgentAsync();

        await UpdatePollAsync(agent, question, new { answer = 100, results = "live" });

        (await ViewAsync(guest, question)).GetProperty("activity").GetProperty("answer").GetInt32().ShouldBe(100);
        (await ControlAsync(question)).GetProperty("answerShown").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task UpdatePoll_WhenTheNumberIsClearedAfterItWasShown_ShouldStayHiddenWhenSetAgain()
    {
        var (question, guest) = await ShownAsync();
        await using var joined = guest;
        await using var agent = await AgentAsync();

        await UpdatePollAsync(agent, question, new { clear_answer = true });
        (await ControlAsync(question)).GetProperty("answerShown").GetBoolean().ShouldBeFalse();
        await UpdatePollAsync(agent, question, new { answer = 100 });

        var view = await ViewAsync(guest, question);
        view.GetProperty("activity").TryGetProperty("answer", out _).ShouldBeFalse();
        view.TryGetProperty("guess", out _).ShouldBeFalse();
    }

    // A guess of 90 against a real number of 100, closed and shown.
    private async Task<(LiveQuestion Question, GuestClient Guest)> ShownAsync()
    {
        var question = await CreateAsync(poll: new { answer = 100 });
        var guest = await JoinAsync(question);
        await question.MoveAsync(LiveQuestion.SLIDE);
        await GuessAsync(guest, question, 90);
        await PostAsync(question, "close");
        await PostAsync(question, "answer");
        return (question, guest);
    }

    [Test]
    public async Task ShowAnswer_WhenThereIsNoRealNumber_ShouldBeRefused()
    {
        var question = await CreateAsync();
        await question.MoveAsync(LiveQuestion.SLIDE);
        await PostAsync(question, "close");

        var response = await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/answer", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldContain("no_correct");
    }

    private static string Range(int lowest, int highest) => JsonSerializer.Serialize(new { question = "How many tests do we have?", lowest, highest });

    private Task<LiveQuestion> CreateAsync(string? slots = null, object? poll = null)
        => LiveQuestion.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT, slots ?? QuestionSeed.GUESS, poll);

    private Task<McpTestClient> AgentAsync() => McpTestClient.ConnectAsAsync(Factory, SignedInAs);

    private static Task<JsonElement> UpdatePollAsync(McpTestClient agent, LiveQuestion question, object settings)
    {
        var args = JsonSerializer.SerializeToNode(settings)!.AsObject();
        args["deck"] = question.Deck;
        args["slide"] = LiveQuestion.SLIDE;
        return SlideCalls.OkAsync(agent, "update_poll", args);
    }

    private Task<JsonElement> ControlAsync(LiveQuestion question)
        => Client.GetFromJsonAsync<JsonElement>($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}");

    private async Task PostAsync(LiveQuestion question, string action)
    {
        var response = await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/{action}", null);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<GuestClient> JoinAsync(LiveQuestion question)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Code);
        return guest;
    }

    private static async Task GuessAsync(GuestClient guest, LiveQuestion question, int value)
    {
        var round = (await question.RoundsAsync())[^1].Id.ToString();
        var response = await guest.AnswerAsync(question.Code, new { round, values = new[] { value }, revision = 0 });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static async Task<JsonElement> ViewAsync(GuestClient guest, LiveQuestion question)
    {
        var response = await guest.GetPollAsync(question.Code);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static (int Others, int Further) Standing(JsonElement view)
    {
        var guess = view.GetProperty("guess");
        return (guess.GetProperty("others").GetInt32(), guess.GetProperty("further").GetInt32());
    }
}
