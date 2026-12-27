using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// What the presenter and the room are sent of a quiz (C10), through the real views, publisher and hub over real rows.
// Only the standings are a fake.
[TestFixture]
[CancelAfter(120000)]
public class QuizPublishTests : PollTestFixture
{
    private FakeQuizBoards Boards => Factory.Services.GetRequiredService<FakeQuizBoards>();

    // The running of the quiz is faked too: this class writes the rows itself, so a move must change none.
    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizBoards.AddTo(services);
        FakeQuizRounds.AddTo(services);
    }

    [Test]
    public async Task Control_InEachPhase_ShouldMatchItsSample()
    {
        var quiz = await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());
        var players = new List<QuizPlayer>();
        foreach (var name in new[] { "Ploy", "Noor", "Aiko", "Marcus" })
        {
            Clock.Advance(TimeSpan.FromSeconds(1));
            players.Add(await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "guest-" + name, name));
        }
        Boards.Set(quiz.Run.Id,
        [
            new(players[0].Id, 900, 1, 2000, 1, 0, 900),
            new(players[1].Id, 870, 1, 2600, 2, 1, 870),
            new(players[2].Id, 500, 1, 9000, 3, -1, 500),
            new(players[3].Id, 400, 1, 9500, 4, 2, 400),
        ]);
        await using var presenter = await HubReceiver.StartAsync(Factory, SignedInAs);
        await presenter.Connection.InvokeAsync("WatchAudience", quiz.Deck.DeckId);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", quiz.Deck.Code);

        var start = await SentAsync(quiz, presenter, guest, "startNamed", step: 0);
        start.GetProperty("phase").GetString().ShouldBe("draft");
        var control = start.GetProperty("quiz");
        control.GetProperty("stage").GetString().ShouldBe("start");
        control.GetProperty("wall").EnumerateArray().Select(n => n.GetString()).ShouldBe(["Marcus", "Aiko", "Noor", "Ploy"]);
        control.GetProperty("ready").GetInt32().ShouldBe(4);
        control.GetProperty("playing").GetInt32().ShouldBe(4);
        control.GetProperty("lead").GetInt32().ShouldBe(30);
        control.GetProperty("presenter").GetString().ShouldBe(await PresenterNameAsync(quiz));

        var waiting = await SentAsync(quiz, presenter, guest, "waiting", step: 1);
        waiting.GetProperty("question").GetString().ShouldBe(LiveQuiz.Q1);
        waiting.GetProperty("options").GetArrayLength().ShouldBe(0);
        waiting.GetProperty("quiz").GetProperty("phase").GetString().ShouldBe("waiting");
        waiting.GetProperty("quiz").GetProperty("correct").GetInt32().ShouldBe(1);

        var scheduled = await quiz.Seed.ScheduledAsync(quiz.Run, 1, Clock.GetUtcNow().AddSeconds(3));
        var ready = await SentAsync(quiz, presenter, guest, "ready", step: 1);
        ready.GetProperty("round").ValueKind.ShouldBe(JsonValueKind.Null);
        ready.GetProperty("quiz").GetProperty("opensInMs").GetInt32().ShouldBe(3000);
        await quiz.DropAsync(scheduled, Clock.GetUtcNow());
        (await ControlAsync(quiz)).GetProperty("quiz").GetProperty("phase").GetString().ShouldBe("waiting");

        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        await quiz.Seed.AnswerAsync(round.Id, "guest-Ploy", 0, 2000);
        await quiz.Seed.AnswerAsync(round.Id, "guest-Noor", 2, 2600);
        var open = await SentAsync(quiz, presenter, guest, "open", step: 1);
        open.GetProperty("round").GetString().ShouldBe(round.Id.ToString());
        open.GetProperty("options").EnumerateArray().Select(o => o.GetString()).ShouldBe(LiveQuiz.Q1_OPTIONS);
        open.GetProperty("answered").GetInt32().ShouldBe(2);
        open.GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([1, 0, 1]);
        open.GetProperty("quiz").GetProperty("gotRight").GetInt32().ShouldBe(1);
        open.GetProperty("clock").GetProperty("limitMs").GetInt32().ShouldBe(20000);
        open.GetProperty("number").GetInt32().ShouldBe(2);

        await quiz.Seed.CloseAsync(round.Id);
        var closed = await SentAsync(quiz, presenter, guest, "closedAnswered", step: 1);
        closed.GetProperty("phase").GetString().ShouldBe("closed");
        closed.GetProperty("answerShown").GetBoolean().ShouldBeFalse();
        closed.GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([1, 0, 1]);

        await quiz.ShowAsync(round.Id, Clock.GetUtcNow());
        var shown = await SentAsync(quiz, presenter, guest, "shownRight", step: 1);
        shown.GetProperty("answerShown").GetBoolean().ShouldBeTrue();
        shown.GetProperty("quiz").GetProperty("phase").GetString().ShouldBe("shown");

        var board = (await SentAsync(quiz, presenter, guest, "boardUp", step: 2)).GetProperty("quiz").GetProperty("board");
        board.GetProperty("after").GetInt32().ShouldBe(1);
        board.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("name").GetString()).ShouldBe(["Ploy", "Noor", "Aiko"]);
        board.GetProperty("climber").GetProperty("name").GetString().ShouldBe("Marcus");

        var winners = (await SentAsync(quiz, presenter, guest, "winnersRevealingThird", step: 6)).GetProperty("quiz");
        winners.GetProperty("revealed").GetInt32().ShouldBe(1);
        winners.GetProperty("podium").GetProperty("rows").GetArrayLength().ShouldBe(3);
        winners.GetProperty("podium").GetProperty("sharedFirst").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task Control_WhenThereIsNoRunOrSession_ShouldBeADraftWithoutAQuiz()
    {
        var poll = await SeedPollAsync();
        await new QuizRowSeed(Factory.Services).QuizAsync(poll.SlideId, slotsJson: LiveQuiz.SLOTS);
        var quiz = new LiveQuiz(Factory.Services, poll, null!);

        var noRun = await ControlAsync(quiz);
        (await Client.DeleteAsync($"/api/decks/{poll.DeckId}/live")).EnsureSuccessStatusCode();
        var noSession = await ControlAsync(quiz);

        foreach (var view in new[] { noRun, noSession })
        {
            view.GetProperty("phase").GetString().ShouldBe("draft");
            view.TryGetProperty("quiz", out _).ShouldBeFalse();
        }
    }

    [Test]
    public async Task Activity_WhenGetReady_ShouldHaveNoOptions()
    {
        var quiz = await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());
        await quiz.RunStepAsync(1);
        await quiz.Seed.ScheduledAsync(quiz.Run, 1, Clock.GetUtcNow().AddSeconds(3));

        var activity = await ActivityAsync(quiz);

        activity.Question.ShouldBe(LiveQuiz.Q1);
        activity.Options.ShouldBeEmpty();
        activity.Round.ShouldBeNull();
        activity.Phase.ShouldBe(PollPhase.Draft);
        activity.Correct.ShouldBeNull();
        activity.Clock.ShouldBeNull();
        activity.Quiz!.OpensInMs.ShouldBe(3000);
    }

    [Test]
    public async Task Activity_WhenSentAgain_ShouldRestampNow()
    {
        var quiz = await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());
        await quiz.RunStepAsync(1);
        await quiz.Seed.ScheduledAsync(quiz.Run, 1, Clock.GetUtcNow().AddSeconds(3));
        await MoveAsync(quiz.Deck.DeckId, quiz.Deck.Slide, 1);
        var composed = Clock.GetUtcNow().ToUnixTimeMilliseconds();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        Clock.Advance(TimeSpan.FromSeconds(1));

        var later = (await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", quiz.Deck.Code)).GetProperty("activity").GetProperty("quiz");

        later.GetProperty("now").GetInt64().ShouldBe(composed + 1000);
        later.GetProperty("opensInMs").GetInt32().ShouldBe(2000);
    }

    [Test]
    public async Task Activity_WhenTheRoundClosedAndTheSlideWasReworded_ShouldShowTheTextsItRanWith()
    {
        var quiz = await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());
        var translations = new TranslationRowSeed(Factory.Services);
        await translations.SettingsAsync(quiz.Deck.DeckId, true, "en", "th");
        await translations.LinesAsync(quiz.Deck.DeckId, quiz.Deck.Slide, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = new Dictionary<string, (string Text, string From)>
            {
                ["/questions/0/question"] = ("ONE-THAI-TEXT", LiveQuiz.Q1),
                ["/questions/0/options/0"] = ("ONE-THAI-OPT", LiveQuiz.Q1_OPTIONS[0]),
            },
        });
        await quiz.RunStepAsync(1);
        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        var open = await ActivityAsync(quiz, "th");
        await quiz.Seed.CloseAsync(round.Id);
        await quiz.SlotsAsync(LiveQuiz.SLOTS.Replace("ONE-TEXT", "REWORDED", StringComparison.Ordinal).Replace("ONE-OPT-B", "REWORDED-B", StringComparison.Ordinal));

        var primary = await ActivityAsync(quiz);
        var thai = await ActivityAsync(quiz, "th");

        open.Question.ShouldBe("ONE-THAI-TEXT");
        open.Options[0].ShouldBe("ONE-THAI-OPT");
        primary.Question.ShouldBe(LiveQuiz.Q1);
        primary.Options.ShouldBe(LiveQuiz.Q1_OPTIONS);
        thai.Question.ShouldBe("ONE-THAI-TEXT");
        thai.Options.ShouldBe(["ONE-THAI-OPT", LiveQuiz.Q1_OPTIONS[1], LiveQuiz.Q1_OPTIONS[2]]);
    }

    [Test]
    public async Task Changed_WhenSomeoneIsNamed_ShouldSendThePresenterTheView()
    {
        var quiz = await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());
        await using var presenter = await HubReceiver.StartAsync(Factory, SignedInAs);
        await presenter.Connection.InvokeAsync("WatchAudience", quiz.Deck.DeckId);
        await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "guest-ploy", "Ploy");

        Factory.Services.GetRequiredService<IQuizChanges>().Changed(quiz.Deck.DeckId, quiz.Deck.Slide);

        var sent = await HubReceiver.NextPollEventAsync(presenter.NextAudienceAsync);
        sent.GetProperty("type").GetString().ShouldBe("pollControl");
        sent.GetProperty("control").GetProperty("quiz").GetProperty("wall")[0].GetString().ShouldBe("Ploy");
    }

    // A pump of its own over a recording publisher, on the fixture's fake clock: answers of a quiz round and marks share
    // one half-second window.
    [Test]
    public async Task Pump_WhenAnswersArrive_ShouldPublishTwiceASecondAtMost()
    {
        var deck = $"deck-{Guid.NewGuid():N}";
        var tallies = new FakePollTallies();
        var published = new FakePollPublisher();
        var timers = new TimerWatchingClock(Clock);
        using var pump = new PollTallyPump(tallies, published, timers, NullLogger<PollTallyPump>.Instance);
        await pump.StartAsync(CancellationToken.None);
        var round = new PollRoundRef(deck, PollKind.Quiz, 2, Guid.NewGuid(), Guid.NewGuid().ToString(), Guid.NewGuid().ToString(), 3);
        async Task AnswerAsync()
        {
            for (var i = 0; i < 20; i++)
            {
                await tallies.ApplyAsync(round, [], [0]);
            }
        }

        await AnswerAsync();
        await WithinAsync(timers.ArmedAsync(deck, 1));
        var first = published.PublishedFor(deck).Count;
        await AnswerAsync();
        new QuizChanges(pump).Changed(deck, 2);
        Clock.Advance(PollTallyPump.Interval - TimeSpan.FromMilliseconds(1));
        var within = published.PublishedFor(deck).Count;
        Clock.Advance(TimeSpan.FromMilliseconds(1));
        await WithinAsync(timers.ArmedAsync(deck, 2));
        var after = published.PublishedFor(deck);

        first.ShouldBe(1);
        within.ShouldBe(1);
        after.ShouldBe([2, 2]);
    }

    // Waits, at most 10 seconds, for the pump.
    private static async Task WithinAsync(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(10))) != task)
        {
            throw new TimeoutException("The pump did not publish within 10 seconds.");
        }
    }

    // Brings the quiz to the step, publishes, and returns the presenter's view after checking it, the GET and the room's
    // state against the sample of that state.
    private async Task<JsonElement> SentAsync(LiveQuiz quiz, HubReceiver presenter, GuestClient guest, string state, int step)
    {
        await quiz.RunStepAsync(step);
        await MoveAsync(quiz.Deck.DeckId, quiz.Deck.Slide, step);
        using var samples = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "quiz.json")));
        var sample = samples.RootElement.GetProperty("states").GetProperty(state);
        await RefreshAudienceAsync(quiz.Deck.DeckId);
        // The activity alone: a real deck has a Q&A room, which the sample leaves null.
        var activity = (await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", quiz.Deck.Code)).GetProperty("activity");
        JsonShape.AssertMatches(activity, sample.GetProperty("audienceState").GetProperty("activity"), state, ActivityShape);

        await Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(quiz.Deck.DeckId, quiz.Deck.Slide);
        var sent = await HubReceiver.NextPollEventAsync(presenter.NextAudienceAsync);
        JsonShape.AssertMatches(sent, sample.GetProperty("pollControl"), state, ScreenShapes.QuizControl);
        var control = await ControlAsync(quiz);
        JsonShape.AssertMatches(control, sample.GetProperty("pollControl").GetProperty("control"), state, ControlShape);
        return sent.GetProperty("control");
    }

    private static JsonShapeOptions ControlShape => new()
    {
        NullablePaths = [.. ScreenShapes.QuizControl.NullablePaths.Select(path => path["control.".Length..])],
    };

    private static JsonShapeOptions ActivityShape => new()
    {
        NullablePaths =
        [
            .. ScreenShapes.QuizAudienceState.NullablePaths.Where(path => path.StartsWith("activity.", StringComparison.Ordinal))
                .Select(path => path["activity.".Length..]),
        ],
    };

    private async Task<PollActivity> ActivityAsync(LiveQuiz quiz, string? language = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var views = scope.ServiceProvider.GetRequiredService<IQuizViews>();
        return (await views.ActivityAsync(quiz.Deck.DeckId, quiz.Deck.SessionId, quiz.Deck.Slide, language))!;
    }

    private async Task<JsonElement> ControlAsync(LiveQuiz quiz)
        => await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{quiz.Deck.DeckId}/polls/{quiz.Deck.Slide}");

    private async Task<string> PresenterNameAsync(LiveQuiz quiz)
    {
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", quiz.Deck.Code);
        var response = await guest.GetPathAsync($"/api/join/{quiz.Deck.Code}");
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("presenterName").GetString()!;
    }
}
