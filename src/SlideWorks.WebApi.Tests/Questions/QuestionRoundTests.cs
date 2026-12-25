using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// A question's rounds (SW-10 C4), driven by the presenter's moves and routes, with the real arrival rule and tally.
[TestFixture]
[CancelAfter(60000)]
public class QuestionRoundTests : PollTestFixture
{
    private const string POLL = """{"question":"Which part should we cut?","options":["The intro","The demo","The recap"]}""";

    [Test]
    public async Task Arrive_OnScales_ShouldOpenARoundWithItsShape()
    {
        var question = await CreateAsync();

        await question.MoveAsync(LiveQuestion.SLIDE);

        var round = (await question.RoundsAsync()).Single();
        round.OpenedAt.ShouldNotBeNull();
        round.Shape.ShouldBe("scales:2:1:5");
    }

    [Test]
    public async Task Arrive_WhenTheShapeChanged_ShouldOpenANewRound()
    {
        var question = await CreateAsync();
        await LeaveAfterAVisitAsync(question);
        (await question.EditAsync(LiveQuestion.Scales(max: 10))).ShouldBeNull();

        await question.MoveAsync(LiveQuestion.SLIDE);

        var rounds = await question.RoundsAsync();
        rounds.Select(r => (r.Number, r.Shape, Open: r.ClosedAt == null))
            .ShouldBe([(1, "scales:2:1:5", false), (2, "scales:2:1:10", true)]);
    }

    [Test]
    public async Task Arrive_WhenOnlyWordingChanged_ShouldReopenTheRound()
    {
        var question = await CreateAsync();
        await LeaveAfterAVisitAsync(question);
        var reworded = LiveQuestion.Scales(minLabel: "Not at all", question: "How true is it today?", statements: ["We know who uses it", "We ship small"]);
        (await question.EditAsync(reworded)).ShouldBeNull();

        await question.MoveAsync(LiveQuestion.SLIDE);

        var round = (await question.RoundsAsync()).Single();
        round.ClosedAt.ShouldBeNull();
        round.Final.ShouldBeNull();
    }

    [Test]
    public async Task Arrive_WhenStatementsWereSwappedAfterTheClose_ShouldStartANewRound()
    {
        var question = await CreateAsync();
        await LeaveAfterAVisitAsync(question);
        (await question.EditAsync(LiveQuestion.Scales(statements: ["We ship small", "We know our users"]))).ShouldBeNull();
        await question.MoveAsync(LiveQuestion.SLIDE);

        var rounds = await question.RoundsAsync();
        rounds.Count.ShouldBe(2);
        rounds[0].Final!.Options.ShouldBe(LiveQuestion.STATEMENTS);
        rounds[1].ClosedAt.ShouldBeNull();
    }

    // The big screen draws the slide's texts by position, so results of texts that have moved would stand beside the wrong
    // ones (SW-10 C4). The slide is on show throughout.
    [Test]
    public async Task View_WhenStatementsAreSwappedAfterTheClose_ShouldBeADraftUntilTheyAreSwappedBack()
    {
        var question = await CreateAsync();
        var (closedRound, guest) = await CloseOnShowAsync(question);
        await using var joined = guest;

        (await question.EditAsync(LiveQuestion.Scales(statements: ["We ship small", "We know our users"]))).ShouldBeNull();

        var view = await ViewAsync(question);
        view.GetProperty("phase").GetString().ShouldBe("draft");
        view.GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("answered").GetInt32().ShouldBe(0);
        view.GetProperty("results").GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("average").ValueKind)
            .ShouldBe([JsonValueKind.Null, JsonValueKind.Null]);
        var activity = await GuestActivityAsync(joined, question);
        activity.GetProperty("phase").GetString().ShouldBe("draft");
        activity.GetProperty("number").GetInt32().ShouldBe(2);
        activity.GetProperty("round").ValueKind.ShouldBe(JsonValueKind.Null);
        await ActAsync(question, "round", HttpStatusCode.Conflict);

        (await question.EditAsync(LiveQuestion.Scales())).ShouldBeNull();

        var back = await ViewAsync(question);
        back.GetProperty("phase").GetString().ShouldBe("closed");
        back.GetProperty("round").GetString().ShouldBe(closedRound);
        back.GetProperty("answered").GetInt32().ShouldBe(1);
        (await GuestActivityAsync(joined, question)).GetProperty("round").GetString().ShouldBe(closedRound);
    }

    [Test]
    public async Task View_WhenAStatementIsRewordedAfterTheClose_ShouldKeepTheRound()
    {
        var question = await CreateAsync();
        var (closedRound, guest) = await CloseOnShowAsync(question);
        await using var joined = guest;

        (await question.EditAsync(LiveQuestion.Scales(statements: ["We know who uses it", "We ship small"]))).ShouldBeNull();

        var view = await ViewAsync(question);
        view.GetProperty("phase").GetString().ShouldBe("closed");
        view.GetProperty("round").GetString().ShouldBe(closedRound);
        (await GuestActivityAsync(joined, question)).GetProperty("round").GetString().ShouldBe(closedRound);
    }

    [Test]
    public async Task View_WhenAPollsOptionsAreSwappedAfterTheClose_ShouldStayClosed()
    {
        var question = await CreateAsync("poll", POLL);
        await question.MoveAsync(LiveQuestion.SLIDE);
        await ActAsync(question, "close");

        (await question.EditAsync("""{"question":"Which part should we cut?","options":["The demo","The intro","The recap"]}""")).ShouldBeNull();

        var view = await ViewAsync(question);
        view.GetProperty("phase").GetString().ShouldBe("closed");
        view.GetProperty("options")[0].GetString().ShouldBe("The intro");
    }

    [Test]
    public async Task Arrive_WhenAPollsOptionsWereSwappedAfterTheClose_ShouldReopenItAsBefore()
    {
        var question = await CreateAsync("poll", POLL);
        await LeaveAfterAVisitAsync(question);
        (await question.EditAsync("""{"question":"Which part should we cut?","options":["The demo","The intro","The recap"]}""")).ShouldBeNull();

        await question.MoveAsync(LiveQuestion.SLIDE);

        var round = (await question.RoundsAsync()).Single();
        round.ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task Close_WhenAnswered_ShouldKeepTheResults()
    {
        var question = await CreateAsync();
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = (await question.RoundsAsync()).Single();
        await Rows.ValuesAsync(round.Id, "guest-sam", 2, 5);
        await Rows.ValuesAsync(round.Id, "guest-mira", 3, 4);
        // One that no longer fits the slide is left out, as the open round's tally leaves it out.
        await Rows.ValuesAsync(round.Id, "guest-alex", 9, 9);

        await question.MoveAsync(LiveQuestion.OTHER);

        var final = (await question.RoundsAsync()).Single().Final.ShouldNotBeNull();
        final.Options.ShouldBe(LiveQuestion.STATEMENTS);
        final.Counts.ShouldBeEmpty();
        final.Answered.ShouldBe(2);
        var rows = final.Results.ShouldBeOfType<QuestionResults.Scales>().Rows;
        rows.Select(r => r.Average).ShouldBe([2.5m, 4.5m]);
        rows[1].Counts.ShouldBe([0, 0, 0, 1, 1]);
    }

    // Agents and print read the stored results (SW-10 C10), whoever closed the round.
    [Test]
    public async Task ClosePoll_WhenAnAgentClosesAnAnsweredScalesRound_ShouldStoreTheResults()
    {
        var question = await CreateAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await SlideCalls.OkAsync(agent, "open_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE });
        var round = (await question.RoundsAsync()).Single();
        round.Shape.ShouldBe("scales:2:1:5");
        await AnswerAsync(question, round.Id, 2, 5);
        await AnswerAsync(question, round.Id, 3, 4);

        await SlideCalls.OkAsync(agent, "close_poll", new { deck = question.Deck, slide = LiveQuestion.SLIDE });

        var closed = (await question.RoundsAsync()).Single();
        closed.ClosedAt.ShouldNotBeNull();
        var final = closed.Final.ShouldNotBeNull();
        final.Answered.ShouldBe(2);
        final.Results.ShouldBeOfType<QuestionResults.Scales>().Rows.Select(r => r.Average).ShouldBe([2.5m, 4.5m]);
    }

    // No edit can do this while a round is open, so the slots are written directly: closing must cope all the same.
    [TestCase("scales", """{"question":"How true is this?","statements":["One","Two","Three"]}""")]
    [TestCase("ranking", """{"question":"What first?","items":["One","Two","Three"]}""")]
    public async Task Close_WhenTheSlidesShapeChangedUnderTheRound_ShouldCloseWithoutTheAnswers(string layout, string slots)
    {
        var question = await CreateAsync();
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = (await question.RoundsAsync()).Single();
        await Rows.ValuesAsync(round.Id, "guest-sam", 2, 5);
        await Rows.LayoutAsync(question.SlideId, layout, slots);

        await ActAsync(question, "close");

        var closed = (await question.RoundsAsync()).Single();
        closed.ClosedAt.ShouldNotBeNull();
        closed.Final!.Answered.ShouldBe(0);
    }

    [Test]
    public async Task EndLive_WhenAQuestionIsOpen_ShouldKeepItsResults()
    {
        var question = await CreateAsync();
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = (await question.RoundsAsync()).Single();
        await Rows.ValuesAsync(round.Id, "guest-sam", 2, 5);

        (await Client.DeleteAsync($"/api/decks/{question.Deck}/live")).EnsureSuccessStatusCode();

        var closed = (await question.RoundsAsync()).Single();
        closed.Final!.Results.ShouldBeOfType<QuestionResults.Scales>().Rows[1].Average.ShouldBe(5m);
    }

    [Test]
    public async Task Reopen_WhenTheShapeChanged_ShouldBeRefusedAndOpenShouldStartTheNext()
    {
        var question = await CreateAsync();
        await LeaveAfterAVisitAsync(question);
        (await question.EditAsync(LiveQuestion.Scales(min: 0))).ShouldBeNull();

        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var polls = scope.ServiceProvider.GetRequiredService<IPolls>();
            (await Should.ThrowAsync<Exception>(() => polls.ReopenAsync(question.Deck, LiveQuestion.SLIDE))).Message.ShouldBe(PollRefusals.WRONG_PHASE);
        }
        await ActAsync(question, "round", HttpStatusCode.Conflict);
        await ActAsync(question, "open");

        (await question.RoundsAsync()).Select(r => (r.Number, r.Shape)).ShouldBe([(1, "scales:2:1:5"), (2, "scales:2:0:5")]);
    }

    [Test]
    public async Task Open_WhenADraftRoundIsOlderThanTheSlidesShape_ShouldWriteTheShapeItOpensWith()
    {
        var question = await CreateAsync(poll: new { opens = "manual" });
        await ActAsync(question, "open");
        await ActAsync(question, "close");
        await ActAsync(question, "round");
        (await question.EditAsync(LiveQuestion.Scales(max: 7))).ShouldBeNull();

        await ActAsync(question, "open");

        var draft = (await question.RoundsAsync())[1];
        draft.OpenedAt.ShouldNotBeNull();
        draft.Shape.ShouldBe("scales:2:1:7");
    }

    [Test]
    public async Task Arrive_WhenAPollBecameScalesAndAPollAgain_ShouldNotRevisitTheFirstRound()
    {
        var question = await CreateAsync("poll", POLL);
        await LeaveAfterAVisitAsync(question);
        (await question.EditAsync(LiveQuestion.Scales(), "scales")).ShouldBeNull();
        await LeaveAfterAVisitAsync(question);
        (await question.EditAsync(POLL, "poll")).ShouldBeNull();

        await ActAsync(question, "round", HttpStatusCode.Conflict);
        await question.MoveAsync(LiveQuestion.SLIDE);

        var rounds = await question.RoundsAsync();
        rounds.Select(r => (r.Number, r.Shape, Open: r.ClosedAt == null))
            .ShouldBe([(1, null, false), (2, "scales:2:1:5", false), (3, null, true)]);
    }

    [Test]
    public async Task Presenter_WhenTheSlideOnShowIsEdited_ShouldOpenNothing()
    {
        var question = await CreateAsync();
        await question.MoveAsync(LiveQuestion.SLIDE);
        await ActAsync(question, "close");
        (await question.EditAsync(LiveQuestion.Scales(max: 10))).ShouldBeNull();

        await question.MoveAsync(LiveQuestion.SLIDE);

        (await question.RoundsAsync()).Single().ClosedAt.ShouldNotBeNull();
    }

    // Arrives, takes one answer and closes, with the presenter left on the slide. Returns the round and a guest in the room.
    private async Task<(string Round, GuestClient Guest)> CloseOnShowAsync(LiveQuestion question)
    {
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = (await question.RoundsAsync()).Single();
        await Rows.ValuesAsync(round.Id, "guest-sam", 2, 5);
        await ActAsync(question, "close");
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Code);
        return (round.Id.ToString(), guest);
    }

    private async Task<JsonElement> ViewAsync(LiveQuestion question)
        => await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}");

    private static async Task<JsonElement> GuestActivityAsync(GuestClient guest, LiveQuestion question)
    {
        var response = await guest.GetPollAsync(question.Code);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("activity");
    }

    // A guest of its own joins and answers over the phone's route.
    private async Task AnswerAsync(LiveQuestion question, Guid roundId, params int[] values)
    {
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Code);
        var response = await guest.AnswerAsync(question.Code, new { round = roundId.ToString(), values, revision = 0 });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private Task<LiveQuestion> CreateAsync(string layout = "scales", string? slots = null, object? poll = null)
        => LiveQuestion.CreateAsync(Factory, Client, SignedInAs, layout, slots, poll);

    // Arrives on the slide and leaves it, so it has one closed round more.
    private static async Task LeaveAfterAVisitAsync(LiveQuestion question)
    {
        await question.MoveAsync(LiveQuestion.SLIDE);
        await question.MoveAsync(LiveQuestion.OTHER);
    }

    // The presenter's button, and the status it should answer with.
    private async Task ActAsync(LiveQuestion question, string action, HttpStatusCode expected = HttpStatusCode.OK)
    {
        var response = await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/{action}", null);
        response.StatusCode.ShouldBe(expected, await response.Content.ReadAsStringAsync());
    }
}
