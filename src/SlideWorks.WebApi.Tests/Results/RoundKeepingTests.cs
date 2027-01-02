using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Questions;
using SlideWorks.WebApi.Tests.Quiz;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// What a round keeps for the results page (SW-12 K3): its question as it closed, a poll's form, and the real number a
// guess was shown with. Rounds are opened, closed and answered through the presenter's routes and IPolls, and slides
// edited with update_slide, so the app writes what is read back. The quiz rounds need the quiz fixture's helpers.
[TestFixture]
public class RoundKeepingTests : QuizRoundFixture
{
    private const string ASKED = "Ship it?";

    private const string REWORDED = "Ship it on Friday?";

    private static string PollSlots(string question) => JsonSerializer.Serialize(new { question, options = new[] { "Yes", "No" } });

    private static string Slots(string layout, string question) => layout == "poll" ? PollSlots(question) : LiveQuestion.Scales(question: question);

    [TestCase("poll")]
    [TestCase("scales")]
    public async Task Close_WhenASlideIsRewordedLater_ShouldKeepTheOldQuestion(string layout)
    {
        var question = await CreateAsync(layout, Slots(layout, ASKED));
        await ActAsync(question, "open");
        await ActAsync(question, "close");

        (await question.EditAsync(Slots(layout, REWORDED))).ShouldBeNull();

        var final = (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull();
        final.Question.ShouldBe(ASKED);
        final.Form.ShouldBe(layout == "poll" ? PollAnswersForm.Choice : null);
        final.Real.ShouldBeNull();
    }

    [Test]
    public async Task Close_WhenAnOpenPollWasReworded_ShouldKeepTheLastWording()
    {
        var question = await CreateAsync("poll", PollSlots(ASKED));
        await ActAsync(question, "open");
        (await question.EditAsync(PollSlots(REWORDED))).ShouldBeNull();

        await ActAsync(question, "close");

        (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull().Question.ShouldBe(REWORDED);
    }

    [Test]
    public async Task Close_WhenARoundWasReopenedAndReworded_ShouldKeepTheLastWording()
    {
        var question = await CreateAsync("poll", PollSlots(ASKED));
        await ActAsync(question, "open");
        await ActAsync(question, "close");
        await WithAsync(services => services.GetRequiredService<IPolls>().ReopenAsync(question.Deck, LiveQuestion.SLIDE));
        var reopened = (await question.RoundsAsync()).ShouldHaveSingleItem().Final;
        (await question.EditAsync(PollSlots(REWORDED))).ShouldBeNull();

        await ActAsync(question, "close");

        reopened.ShouldBeNull();
        (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull().Question.ShouldBe(REWORDED);
    }

    [Test]
    public async Task Close_WhenTheRoundIsAQuickPolls_ShouldKeepItsQuestionAsAChoice()
    {
        var poll = await SeedPollAsync();
        var seed = new QuickPollSeed(Factory.Services);
        var quick = await seed.QuickPollAsync(poll.DeckId, poll.SessionId, poll.Slide, QuickPreset.YesNo, ASKED);
        var round = await seed.RoundAsync(quick.Id);

        await seed.CloseAsync(round.Id);

        var final = (await RoundAsync(round.Id)).Final.ShouldNotBeNull();
        final.Question.ShouldBe(ASKED);
        final.Form.ShouldBe(PollAnswersForm.Choice);
    }

    // The closes that nobody asks for by name.
    [TestCase("timeLimit")]
    [TestCase("nextSlide")]
    [TestCase("endOfTalk")]
    public async Task Close_WhenTheAppClosesTheRound_ShouldKeepItsQuestion(string by)
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Limit = 10 });
        using var opened = await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/open", null);
        opened.EnsureSuccessStatusCode();
        var id = await DbAsync(db => db.PollRounds.Where(r => r.SessionId == poll.SessionId && r.SlideId == poll.SlideId).Select(r => r.Id).SingleAsync());

        if (by == "timeLimit")
        {
            Clock.Advance(TimeSpan.FromSeconds(11));
            await WithAsync(services => services.GetRequiredService<IPolls>().CloseDueAsync(id));
        }
        else if (by == "nextSlide")
        {
            await MoveAsync(poll.DeckId, poll.OtherSlide);
        }
        else
        {
            (await EndLiveStatusAsync(poll)).ShouldBeInRange(200, 299);
        }

        var round = await RoundAsync(id);
        round.ClosedAt.ShouldNotBeNull();
        var final = round.Final.ShouldNotBeNull();
        final.Question.ShouldBe(PollSeed.QUESTION);
        final.Form.ShouldBe(PollAnswersForm.Choice);
    }

    [TestCase(42)]
    [TestCase(0)]
    public async Task ShowAnswer_WhenTheNumberChangesLater_ShouldKeepTheOneShown(int shown)
    {
        var question = await CreateAsync("guess", QuestionSeed.GUESS, new { answer = shown });
        await ActAsync(question, "open");
        await ActAsync(question, "close");
        var closed = (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull();

        await ActAsync(question, "answer");
        var atShow = (await question.RoundsAsync()).ShouldHaveSingleItem();
        await SetAnswerAsync(question, 77);
        var changed = (await question.RoundsAsync()).ShouldHaveSingleItem();

        closed.Real.ShouldBeNull();
        atShow.AnswerShownAt.ShouldNotBeNull();
        atShow.Final.ShouldNotBeNull().Real.ShouldBe(shown);
        changed.AnswerShownAt.ShouldBeNull();
        changed.Final.ShouldNotBeNull().Real.ShouldBe(shown);
        await ActAsync(question, "answer");
        (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull().Real.ShouldBe(77);
    }

    [Test]
    public async Task ShowAnswer_WhenAPollHasACorrectOption_ShouldKeepNoNumber()
    {
        var question = await CreateAsync("poll", PollSlots(ASKED), new { correct = 1 });
        await ActAsync(question, "open");
        await ActAsync(question, "close");

        await ActAsync(question, "answer");

        var round = (await question.RoundsAsync()).ShouldHaveSingleItem();
        round.AnswerShownAt.ShouldNotBeNull();
        round.Final.ShouldNotBeNull().Real.ShouldBeNull();
    }

    [Test]
    public async Task Close_WhenTheRoundIsFromBefore_ShouldReadWithNothingKept()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.AnswerAsync(round.Id, "guest-1", 0);
        await Rows.CloseAsync(round.Id, joinedAtClose: 1, asBefore: true);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        var results = await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = poll.DeckId, slide = poll.Slide });

        var final = (await RoundAsync(round.Id)).Final.ShouldNotBeNull();
        final.Question.ShouldBeNull();
        final.Form.ShouldBeNull();
        final.Real.ShouldBeNull();
        results.GetRawText().ShouldContain(PollSeed.OPTIONS[0]);
    }

    [Test]
    public async Task Close_WhenTheRoundIsAQuizzes_ShouldKeepWhatItDidBefore()
    {
        var seeded = await SeedQuizAsync();
        var round = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);

        await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));

        var stored = await DbAsync(db => db.Database.SqlQuery<string>($"SELECT \"Final\" AS \"Value\" FROM \"PollRounds\" WHERE \"Id\" = {round.Id}").SingleAsync());
        using var json = JsonDocument.Parse(stored);
        json.RootElement.EnumerateObject().Select(p => p.Name).ShouldBe(["options", "counts", "answered", "question"]);
    }

    [TestCase("guess")]
    [TestCase("poll")]
    public async Task PollResults_WhenARoundKeepsMore_ShouldReadAsBefore(string layout)
    {
        var guess = layout == "guess";
        var question = guess
            ? await CreateAsync(layout, QuestionSeed.GUESS, new { answer = 42 })
            : await CreateAsync(layout, PollSlots(ASKED), new { correct = 1 });
        await ActAsync(question, "open");
        await ActAsync(question, "close");
        await ActAsync(question, "answer");
        var kept = (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull();
        var (results, state) = await ReadAsync(question);

        await ForgetAsync(question);
        var (resultsBefore, stateBefore) = await ReadAsync(question);

        kept.Question.ShouldNotBeNull();
        (guess ? kept.Real : (int?)kept.Form).ShouldNotBeNull();
        (await question.RoundsAsync()).ShouldHaveSingleItem().Final.ShouldNotBeNull().Question.ShouldBeNull();
        results.ShouldBe(resultsBefore);
        state.ShouldBe(stateBefore);
    }

    private Task<LiveQuestion> CreateAsync(string layout, string slots, object? poll = null)
        => LiveQuestion.CreateAsync(Factory, Client, SignedInAs, layout, slots, poll);

    private async Task ActAsync(LiveQuestion question, string action)
    {
        using var response = await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/{action}", null);
        response.EnsureSuccessStatusCode();
    }

    private async Task SetAnswerAsync(LiveQuestion question, int answer)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await SlideCalls.OkAsync(agent, "update_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE, answer });
    }

    // get_poll_results and the presenter's state as they are on the wire, without the state's sequence stamp.
    private async Task<(string Results, string State)> ReadAsync(LiveQuestion question)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var results = await SlideCalls.OkAsync(agent, "get_poll_results", new { deck = question.Deck, slide = LiveQuestion.SLIDE });
        var state = JsonNode.Parse(await Client.GetStringAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}")).ShouldNotBeNull().AsObject();
        state.Remove("seq").ShouldBeTrue();
        return (results.GetRawText(), state.ToJsonString());
    }

    // Takes from the slide's round what rounds now keep, which leaves it as one closed before they did.
    private async Task ForgetAsync(LiveQuestion question)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.PollRounds.SingleAsync(r => r.SlideId == question.SlideId);
        round.Final = round.Final.ShouldNotBeNull() with { Question = null, Form = null, Real = null };
        await db.SaveChangesAsync();
    }
}
