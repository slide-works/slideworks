using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// What GET /api/render/{id}/print holds for a question slide (SW-10 C10). Rounds and answers are seeded into the rows,
// and every expected number is worked out by hand.
[TestFixture]
[CancelAfter(60000)]
public class QuestionPrintTests : PollTestFixture
{
    private static readonly string[] POLL_KEYS =
        ["slide", "phase", "number", "answered", "counts", "answerShown", "correct", "pick", "max", "answers", "replies", "words"];

    [SetUp]
    public void NewMinute() => Clock.Advance(TimeSpan.FromMinutes(2));

    [Test]
    public async Task Print_WhenARankingRoundClosed_ShouldCarryItsOrder()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, RankingQuestion.LAYOUT);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 1, 0, 2);
        await Rows.ValuesAsync(question.Round.Id, "guest-b", 1, 2, 0);
        await Rows.ValuesAsync(question.Round.Id, "guest-c", 0, 1, 2);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 3);

        var printed = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();

        printed.EnumerateObject().Select(p => p.Name).ShouldBe([.. POLL_KEYS, "ask", "results"], ignoreOrder: true);
        ShouldMatchTheSample(printed, RankingQuestion.LAYOUT);
        printed.GetProperty("slide").GetInt32().ShouldBe(question.Slide.Slide);
        printed.GetProperty("phase").GetString().ShouldBe("closed");
        printed.GetProperty("answered").GetInt32().ShouldBe(3);
        printed.GetProperty("counts").GetArrayLength().ShouldBe(0);
        printed.GetProperty("ask").GetRawText().ShouldBe("""{"type":"ranking","find":"order"}""");
        printed.GetProperty("results").GetRawText().ShouldBe(
            """{"type":"ranking","rows":[{"average":2},{"average":1.3},{"average":2.7}],"order":[1,0,2],"runoff":null}""");
    }

    [Test]
    public async Task Print_WhenARoundIsOpenAndResultsWaitForClose_ShouldCarryThemLive()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, results: PollResults.AfterClose);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 2, 5);
        await Rows.ValuesAsync(question.Round.Id, "guest-b", 3, 4);
        await Rows.ValuesAsync(question.Round.Id, "guest-c", 1, 1, 1);

        var printed = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();

        ShouldMatchTheSample(printed, ScalesQuestion.LAYOUT);
        printed.GetProperty("phase").GetString().ShouldBe("open");
        printed.GetProperty("answered").GetInt32().ShouldBe(2);
        printed.GetProperty("results").GetRawText().ShouldBe(
            """{"type":"scales","rows":[{"average":2.5,"counts":[0,1,1,0,0]},{"average":4.5,"counts":[0,0,0,1,1]}]}""");
    }

    // A longer scale changes the shape and keeps the texts; a reworded statement keeps the shape and changes the texts.
    [TestCase("""{ "question": "How true is this of our team today?", "statements": ["We know who our users are", "We talk about what went wrong"], "max": 7 }""")]
    [TestCase("""{ "question": "How true is this of our team today?", "statements": ["We know who our users are", "We fix what went wrong"] }""")]
    public async Task Print_WhenTheShapeChanged_ShouldLeaveTheRoundOut(string slots)
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 5, 2);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1);
        (await PrintAsync(question.Slide)).ShouldHaveSingleItem();

        await Rows.LayoutAsync(question.Slide.SlideId, ScalesQuestion.LAYOUT, slots);

        (await PrintAsync(question.Slide)).ShouldBeEmpty();
    }

    [Test]
    public async Task Print_WhenAQuestionSlideBecameAPoll_ShouldLeaveItsRoundOut()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 5, 2);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1);
        // The poll's options are the statements, so only the shape says the round is not the poll's.
        var slots = JsonSerializer.Serialize(new { question = QuestionSeed.QUESTION, options = QuestionSeed.STATEMENTS });

        await Rows.LayoutAsync(question.Slide.SlideId, "poll", slots);

        (await PrintAsync(question.Slide)).ShouldBeEmpty();
    }

    // The number is set all along; only the round says whether it was shown.
    [Test]
    public async Task Print_WhenTheAnswerWasNotShown_ShouldLeaveItOut()
    {
        var question = await SeedGuessAsync(answer: 137);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 120);
        var open = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1);
        var closed = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();

        foreach (var printed in new[] { open, closed })
        {
            printed.GetProperty("results").GetProperty("middle").GetInt32().ShouldBe(120);
            printed.GetProperty("answerShown").GetBoolean().ShouldBeFalse();
            printed.EnumerateObject().Select(p => p.Name).ShouldBe([.. POLL_KEYS, "ask", "results"], ignoreOrder: true);
        }
    }

    // 0 is a real number like any other.
    [TestCase(137)]
    [TestCase(0)]
    public async Task Print_WhenTheAnswerWasShown_ShouldCarryIt(int answer)
    {
        var question = await SeedGuessAsync(answer);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 120);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1, answerShown: true);

        var printed = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();

        ShouldMatchTheSample(printed, "guessShown");
        printed.GetProperty("answerShown").GetBoolean().ShouldBeTrue();
        printed.GetProperty("answer").GetInt32().ShouldBe(answer);

        // A second round that hasn't shown it prints without it, though the first one did.
        var second = await Rows.RoundAsync(question.Slide.SlideId, question.Slide.SessionId, number: 2);
        await Rows.ValuesAsync(second.Id, "guest-a", 130);

        var again = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();

        again.GetProperty("number").GetInt32().ShouldBe(2);
        again.GetProperty("answerShown").GetBoolean().ShouldBeFalse();
        again.TryGetProperty("answer", out _).ShouldBeFalse();
    }

    // The last talk's PDF can be made after it has ended. A number set for the next talk was never shown in that one.
    [TestCase("""{ "answer": 333 }""")]
    [TestCase("""{ "clear_answer": true }""")]
    public async Task Print_WhenTheNumberChangesAfterTheTalkEnded_ShouldLeaveItOut(string change)
    {
        var question = await SeedGuessAsync(answer: 137);
        await Rows.ValuesAsync(question.Round.Id, "guest-a", 120);
        await Rows.CloseAsync(question.Round.Id, joinedAtClose: 1, answerShown: true);
        await EndTalkAsync(question.Slide);
        (await PrintAsync(question.Slide)).ShouldHaveSingleItem().GetProperty("answer").GetInt32().ShouldBe(137);

        await UpdatePollAsync(question.Slide, change);

        var printed = (await PrintAsync(question.Slide)).ShouldHaveSingleItem();
        printed.GetProperty("results").GetProperty("middle").GetInt32().ShouldBe(120);
        printed.GetProperty("answerShown").GetBoolean().ShouldBeFalse();
        printed.EnumerateObject().Select(p => p.Name).ShouldNotContain("answer");
    }

    [Test]
    public async Task Print_WhenAPollsCorrectChangesAfterTheTalkEnded_ShouldStillShowIt()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Correct = 1 });
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(round.Id, "guest-a", 1);
        await Rows.CloseAsync(round.Id, joinedAtClose: 1, answerShown: true);
        await EndTalkAsync(poll);

        await UpdatePollAsync(poll, """{ "correct": 2 }""");

        var printed = (await PrintAsync(poll)).ShouldHaveSingleItem();
        printed.GetProperty("answerShown").GetBoolean().ShouldBeTrue();
        printed.GetProperty("correct").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task Print_WhenAPollRan_ShouldKeepThePollsFields()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(round.Id, "guest-a", 1);

        var printed = (await PrintAsync(poll)).ShouldHaveSingleItem();

        printed.EnumerateObject().Select(p => p.Name).ShouldBe(POLL_KEYS, ignoreOrder: true);
    }

    private async Task<SeededQuestion> SeedGuessAsync(int answer)
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT);
        await Rows.SettingsAsync(question.Slide.SlideId, PollSettings.Default with { Results = PollResults.AfterClose, Answer = answer });
        return question;
    }

    private async Task EndTalkAsync(SeededPoll slide)
        => (await Client.DeleteAsync($"/api/decks/{slide.DeckId}/live")).EnsureSuccessStatusCode();

    private async Task UpdatePollAsync(SeededPoll slide, string change)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var args = JsonSerializer.Deserialize<Dictionary<string, object>>(change)!;
        args["deck"] = slide.DeckId;
        args["slide"] = slide.Slide;
        await SlideCalls.OkAsync(agent, "update_poll", args);
    }

    // The real entry against the print message of its type's sample in questions.json.
    private static void ShouldMatchTheSample(JsonElement printed, string sample)
    {
        using var samples = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "questions.json")));
        JsonShape.AssertMatches(printed, samples.RootElement.GetProperty(sample).GetProperty("print"), $"{sample}.print", ScreenShapes.PollQuestionPrint);
    }

    private async Task<IReadOnlyList<JsonElement>> PrintAsync(SeededPoll slide)
    {
        var token = Factory.Services.GetRequiredService<IRenderTokens>().Issue(slide.DeckId, RenderPurpose.Print);
        using var browser = ClientFor(TestUser.Anonymous);
        browser.DefaultRequestHeaders.Add("X-Render-Token", token);
        var response = await browser.GetAsync($"/api/render/{slide.DeckId}/print");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        return view.GetProperty("polls").EnumerateArray().ToList();
    }
}
