using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// What the screens are sent about a question (SW-10 C4, C5), through the real tally, publisher and routes. Each test
// publishes, then puts an audienceEnded marker on the bus and reads the guest's frames up to it, as PollFramePrivacyTests
// does. The app is shared by the fixture, so each test seeds its own deck.
[TestFixture]
[CancelAfter(60000)]
public class QuestionPublishTests : PollTestFixture
{
    // Averages of [4, 3] and [5, 1].
    private static readonly decimal[] _averages = [4.5m, 2m];

    // The same with a third answer of [3, 2].
    private static readonly decimal[] _withThird = [4m, 2m];

    [Test]
    public async Task Publish_WhenResultsAreLive_ShouldSendRoomNumbersToPhonesAndResultsToThePresenter()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await using var presenter = await HubReceiver.StartAsync(Factory, SignedInAs);
        await presenter.Connection.InvokeAsync("WatchAudience", question.Slide.DeckId);
        await using var guest = await JoinAsync(question);
        await AnswerTwiceAsync(question);
        (await guest.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 3, 2 }, revision = 0 })).EnsureSuccessStatusCode();
        var view = await ViewAsync(guest, question);
        JsonShape.AssertMatches(view, QuestionSeed.ScalesSample("guestView"), "questions.json scales.guestView", ScreenShapes.PollQuestionGuestView);
        JsonShape.AssertMatches(view.GetProperty("activity"), QuestionSeed.ScalesSample("activity"), "questions.json scales.activity", ScreenShapes.PollQuestionActivity);

        var tallies = await PublishAsync(question, guest);

        var tally = tallies.Last(t => t.GetProperty("answered").GetInt32() == 3);
        JsonShape.AssertMatches(tally, QuestionSeed.ScalesSample("tally"), "questions.json scales.tally", ScreenShapes.PollQuestionTally);
        tally.GetProperty("counts").ValueKind.ShouldBe(JsonValueKind.Null);
        Numbers(tally.GetProperty("room")).ShouldBe(_withThird);
        JsonElement control;
        do
        {
            control = (await HubReceiver.NextPollEventAsync(presenter.NextAudienceAsync)).GetProperty("control");
        }
        while (control.GetProperty("answered").GetInt32() < 3);
        JsonShape.AssertMatches(control, QuestionSeed.ScalesSample("control"), "questions.json scales.control", ScreenShapes.PollQuestionControl);
        control.GetProperty("counts").GetArrayLength().ShouldBe(0);
        control.GetProperty("ask").GetProperty("minLabel").GetString().ShouldBe("Not at all");
        var rows = control.GetProperty("results").GetProperty("rows");
        rows.EnumerateArray().Select(r => r.GetProperty("average").GetDecimal()).ShouldBe(_withThird);
        Numbers(rows[0].GetProperty("counts")).ShouldBe([0, 0, 1, 1, 1]);
    }

    [Test]
    public async Task Publish_WhenTheRoundIsClosed_ShouldSendTheFinalNumbers()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, results: PollResults.AfterClose);
        await using var guest = await JoinAsync(question);
        await AnswerTwiceAsync(question);
        await Rows.CloseAsync(question.Round.Id, 2);

        var tallies = await PublishAsync(question, guest);
        var view = await ViewAsync(guest, question);

        var tally = tallies.ShouldHaveSingleItem();
        tally.GetProperty("answered").GetInt32().ShouldBe(2);
        Numbers(tally.GetProperty("room")).ShouldBe(_averages);
        Numbers(view.GetProperty("tally").GetProperty("room")).ShouldBe(_averages);
        view.GetProperty("activity").GetProperty("phase").GetString().ShouldBe("closed");
    }

    // The slide goes from 5 steps to 10 after its round closed, so that round is history (C4).
    [Test]
    public async Task View_WhenTheClosedRoundHasAnotherShape_ShouldBeADraftOfTheNextRound()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs);
        await using var guest = await JoinAsync(question);
        await AnswerTwiceAsync(question);
        await Rows.CloseAsync(question.Round.Id, 2);
        await Rows.LayoutAsync(question.Slide.SlideId, "scales", JsonSerializer.Serialize(new { question = QuestionSeed.QUESTION, statements = QuestionSeed.STATEMENTS, max = 10 }));
        await RefreshAudienceAsync(question.Slide.DeckId);

        var view = await ViewAsync(guest, question);
        var control = await ControlAsync(question);

        view.GetProperty("activity").GetProperty("phase").GetString().ShouldBe("draft");
        view.GetProperty("activity").GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("activity").GetProperty("round").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("tally").ValueKind.ShouldBe(JsonValueKind.Null);
        control.Phase.ShouldBe(PollPhase.Draft);
        control.Number.ShouldBe(2);
        control.Answered.ShouldBe(0);
        control.Rounds.ShouldHaveSingleItem().Answered.ShouldBe(2);
        control.Results.ShouldBeOfType<Core.Polls.Questions.QuestionResults.Scales>().Rows[0].Counts.Count.ShouldBe(10);
    }

    private async Task<Features.Polls.Contracts.PollControlView> ControlAsync(SeededQuestion question)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IPolls>().ControlAsync(question.Slide.DeckId, question.Slide.Slide))!;
    }

    private async Task AnswerTwiceAsync(SeededQuestion question)
    {
        await Rows.ValuesAsync(question.Round.Id, "first", 4, 3);
        await Rows.ValuesAsync(question.Round.Id, "second", 5, 1);
    }

    private async Task<GuestClient> JoinAsync(SeededQuestion question)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code);
        return guest;
    }

    private static async Task<JsonElement> ViewAsync(GuestClient guest, SeededQuestion question)
    {
        var response = await guest.GetPollAsync(question.Slide.Code);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    // Publishes the slide once and returns the tallies the guest got before the marker.
    private async Task<List<JsonElement>> PublishAsync(SeededQuestion question, GuestClient guest)
    {
        await Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(question.Slide.DeckId, question.Slide.Slide);
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(question.Slide.DeckId));
        var tallies = new List<JsonElement>();
        for (var frame = await guest.NextAudienceAsync(); frame.GetProperty("type").GetString() != "audienceEnded"; frame = await guest.NextAudienceAsync())
        {
            if (frame.GetProperty("type").GetString() == "pollTally")
            {
                tallies.Add(frame);
            }
        }
        return tallies;
    }

    private static IEnumerable<decimal> Numbers(JsonElement list) => list.EnumerateArray().Select(n => n.GetDecimal());
}
