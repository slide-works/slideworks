using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Questions;

// A changed real number that crosses Show the answer or Close (SW-10 C6). One side is held inside its transaction after its
// write and the other started: only poll:<deck id> makes it wait, and it is taken after deck:<deck id> without a deadlock.
// Postgres only, because SQLite runs one writer at a time whatever the code locks.
[TestFixture]
[NeedsPostgres]
[CancelAfter(60000)]
public class GuessAnswerRaceTests : PollTestFixture
{
    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(30);

    private readonly AdvisoryLockWatch _locks = new();
    private readonly WriteHold _roundUpdate = new(WriteHold.Writes("UPDATE", "PollRounds"), WriteHold.Writes("UPDATE", "Polls"));
    private readonly WriteHold _settingsUpdate = new(WriteHold.Writes("UPDATE", "Polls"), WriteHold.Writes("UPDATE", "PollRounds"));

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _roundUpdate, _settingsUpdate));

    [TearDown]
    public void LetGo()
    {
        _roundUpdate.Disarm();
        _settingsUpdate.Disarm();
    }

    [Test]
    public async Task UpdatePoll_WhenTheAnswerIsBeingShown_ShouldHideTheNewNumber()
    {
        var question = await ClosedAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _roundUpdate.Arm(_locks.SecondAsked);

        var show = PostAsync(question, "answer");
        await Bounded.AwaitAsync(_roundUpdate.Engaged, "the show's write", _bound);
        var change = ChangeAsync(agent, question);

        (await show).StatusCode.ShouldBe(HttpStatusCode.OK);
        await change;
        (await ControlAsync(question)).GetProperty("answerShown").GetBoolean().ShouldBeFalse();
    }

    // Show the answer pressed while the number is being changed comes after the change, and shows the new one.
    [Test]
    public async Task ShowAnswer_WhenTheNumberIsBeingChanged_ShouldShowTheNewOne()
    {
        var question = await ClosedAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _settingsUpdate.Arm(_locks.SecondAsked);

        var change = ChangeAsync(agent, question);
        await Bounded.AwaitAsync(_settingsUpdate.Engaged, "the change's write", _bound);
        var show = PostAsync(question, "answer");

        await change;
        (await show).StatusCode.ShouldBe(HttpStatusCode.OK);
        var control = await ControlAsync(question);
        control.GetProperty("answerShown").GetBoolean().ShouldBeTrue();
        control.GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(200);
    }

    [Test]
    public async Task UpdatePoll_WhenTheRoundIsClosing_ShouldWaitAndThenChangeTheNumber()
    {
        var question = await OpenAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        _locks.Watch(WebApi.Features.Polls.Polls.DeckLock(question.Deck));
        _roundUpdate.Arm(_locks.SecondAsked);

        var close = PostAsync(question, "close");
        await Bounded.AwaitAsync(_roundUpdate.Engaged, "the close's write", _bound);
        var change = ChangeAsync(agent, question);

        (await close).StatusCode.ShouldBe(HttpStatusCode.OK);
        await change;
        var control = await ControlAsync(question);
        control.GetProperty("phase").GetString().ShouldBe("closed");
        control.GetProperty("answerShown").GetBoolean().ShouldBeFalse();
        control.GetProperty("settings").GetProperty("answer").GetInt32().ShouldBe(200);
    }

    private async Task<LiveQuestion> OpenAsync()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, GuessQuestion.LAYOUT, QuestionSeed.GUESS, new { answer = 100 });
        await question.MoveAsync(LiveQuestion.SLIDE);
        return question;
    }

    private async Task<LiveQuestion> ClosedAsync()
    {
        var question = await OpenAsync();
        (await PostAsync(question, "close")).StatusCode.ShouldBe(HttpStatusCode.OK);
        return question;
    }

    private static Task<JsonElement> ChangeAsync(McpTestClient agent, LiveQuestion question)
        => SlideCalls.OkAsync(agent, "update_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE, answer = 200 });

    private Task<HttpResponseMessage> PostAsync(LiveQuestion question, string action)
        => Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/{action}", null);

    private Task<JsonElement> ControlAsync(LiveQuestion question)
        => Client.GetFromJsonAsync<JsonElement>($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}");
}
