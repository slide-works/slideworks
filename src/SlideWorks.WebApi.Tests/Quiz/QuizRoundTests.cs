using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// Running a quiz (C7): arrivals, the presenter's actions, and what each leaves behind.
[TestFixture]
public class QuizRoundTests : QuizRoundFixture
{
    private static readonly string[] _firstOptions = ["The primary", "The manager", "Everyone"];

    private readonly Faults _faults = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.AddSingleton<IPollPublisher>(provider => new FaultyPublisher(provider.GetRequiredService<FakePollPublisher>(), _faults));
        services.AddSingleton<IAudienceRelay>(provider => new FaultyRelay(provider.GetRequiredService<FakeAudienceRelay>(), _faults));
    }

    [Test]
    public async Task Arrive_WhenAQuestionIsReached_ShouldMakeTheRunAndScheduleIt()
    {
        var seeded = await SeedQuizAsync();

        await ArriveAsync(seeded, Q1);

        var run = await CurrentRunAsync(seeded);
        run.Number.ShouldBe(1);
        run.Step.ShouldBe(Q1);
        var round = (await QuizRoundsAsync(seeded)).ShouldHaveSingleItem();
        round.QuizRunId.ShouldBe(run.Id);
        round.Question.ShouldBe(1);
        round.OpensAt.ShouldBe(Clock.GetUtcNow().AddSeconds(3));
        round.OpenedAt.ShouldBeNull();
        round.ClosedAt.ShouldBeNull();
        Publisher.PublishedFor(seeded.DeckId).ShouldBe([seeded.Slide]);
        Relay.RefreshedFor(seeded.DeckId).ShouldBeGreaterThan(0);
    }

    [Test]
    public async Task Arrive_WhenAQuestionIsOpen_ShouldCloseAndCountIt()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await Quiz.AnswerAsync(open.Id, "guest one", 0, 1000);
        await Quiz.AnswerAsync(open.Id, "guest two", 0, 2000);
        await Quiz.AnswerAsync(open.Id, "guest three", 2, 3000);
        var revision = (await CurrentRunAsync(seeded)).Revision;

        await ArriveAsync(seeded, Q2);

        var closed = await RoundAsync(open.Id);
        closed.ClosedAt.ShouldNotBeNull();
        closed.JoinedAtClose.ShouldNotBeNull();
        closed.Final.ShouldNotBeNull();
        closed.Final.Question.ShouldBe("Who is paged first?");
        closed.Final.Options.ShouldBe(_firstOptions);
        closed.Final.Counts.ShouldBe([2, 0, 1]);
        closed.Final.Answered.ShouldBe(3);
        var next = await LastRoundAsync(seeded);
        next.Question.ShouldBe(2);
        next.OpenedAt.ShouldBeNull();
        next.ClosedAt.ShouldBeNull();
        (await CurrentRunAsync(seeded)).Revision.ShouldBeGreaterThan(revision);
    }

    [Test]
    public async Task Arrive_WhenTheQuestionRanBefore_ShouldNotReopenIt()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await ArriveAsync(seeded, START);

        await ArriveAsync(seeded, Q1);

        var rounds = await QuizRoundsAsync(seeded);
        rounds.ShouldHaveSingleItem().Id.ShouldBe(open.Id);
        rounds[0].ClosedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Arrive_WhenPressedOnDuringGetReady_ShouldDropTheRound()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);

        await ArriveAsync(seeded, Q2);

        var rounds = await QuizRoundsAsync(seeded);
        rounds.Count.ShouldBe(2);
        rounds[0].ClosedAt.ShouldNotBeNull();
        rounds[0].OpenedAt.ShouldBeNull();
        rounds[0].Final.ShouldBeNull();
        rounds[1].Question.ShouldBe(2);
    }

    [Test]
    public async Task Arrive_WhenBackOnADroppedQuestion_ShouldScheduleItAgain()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        await ArriveAsync(seeded, Q1, seeded.OtherSlide);
        (await LastRoundAsync(seeded)).ClosedAt.ShouldNotBeNull();

        await ArriveAsync(seeded, Q1);

        var rounds = await QuizRoundsAsync(seeded);
        rounds.Count.ShouldBe(2);
        rounds[1].Question.ShouldBe(1);
        rounds[1].ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task Arrive_WhenTheStateRepeats_ShouldChangeAndPublishNothing()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var published = Publisher.PublishedFor(seeded.DeckId).Count;

        await ArriveAsync(seeded, Q1);

        (await QuizRoundsAsync(seeded)).Count.ShouldBe(1);
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published);
    }

    [Test]
    public async Task Arrive_WhenOnlyTheStepChanges_ShouldSaveAndPublishIt()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, WINNERS);
        var published = Publisher.PublishedFor(seeded.DeckId).Count;

        await ArriveAsync(seeded, WINNERS + 1);

        (await CurrentRunAsync(seeded)).Step.ShouldBe(WINNERS + 1);
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published + 1);
    }

    [Test]
    public async Task Arrive_WhenItIsNoLongerCurrent_ShouldDoNothing()
    {
        var seeded = await SeedQuizAsync();
        var asked = 0;

        await RunAsync(rounds => rounds.ArriveAsync(seeded.DeckId, seeded.Slide, Q1, () => Task.FromResult(++asked == 0)));

        asked.ShouldBe(1);
        (await QuizRoundsAsync(seeded)).ShouldBeEmpty();
        Publisher.PublishedFor(seeded.DeckId).ShouldBeEmpty();
    }

    [Test]
    public async Task Arrive_WhenTheQuizOpensByHand_ShouldWaitForStart()
    {
        var seeded = await SeedQuizAsync(QuizRowSeed.Settings with { Opens = PollOpens.Manual });
        await ArriveAsync(seeded, Q1);
        (await QuizRoundsAsync(seeded)).ShouldBeEmpty();
        var at = await AtAsync(seeded, 1);

        await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));
        var scheduled = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(1));
        await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));

        scheduled.OpenedAt.ShouldBeNull();
        scheduled.OpensAt.ShouldBe(Clock.GetUtcNow().AddSeconds(2));
        var open = (await QuizRoundsAsync(seeded)).ShouldHaveSingleItem();
        open.OpenedAt.ShouldBe(Clock.GetUtcNow());
        open.ClosesAt.ShouldBe(Clock.GetUtcNow().AddSeconds(20));
        open.LimitMs.ShouldBe(20_000);
        open.Correct.ShouldBe(1);
    }

    [TestCase(999, false)]
    [TestCase(1000, true)]
    public async Task Start_OnAReadyQuestion_ShouldOpenItOnlyASecondAfterItWasScheduled(int laterMs, bool opens)
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        var published = Publisher.PublishedFor(seeded.DeckId).Count;
        Clock.Advance(TimeSpan.FromMilliseconds(laterMs));

        var view = await RoundsAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));

        view.ShouldNotBeNull();
        ((await LastRoundAsync(seeded)).OpenedAt != null).ShouldBe(opens);
        (Publisher.PublishedFor(seeded.DeckId).Count - published).ShouldBe(opens ? 1 : 0);
        (await OpenedInTheLogAsync(seeded, "started quiz question")).ShouldBe(opens ? 1 : 0);
    }

    [Test]
    public async Task Arrive_WhenTheQuizScoresForAccuracy_ShouldMakeTheRunSo()
    {
        var seeded = await SeedQuizAsync(QuizRowSeed.Settings with { Scoring = QuizScoringMode.Accuracy });

        await ArriveAsync(seeded, START);

        (await CurrentRunAsync(seeded)).Scoring.ShouldBe(QuizScoringMode.Accuracy);
    }

    [Test]
    public async Task Open_WhenTheScoringChangedBeforeTheFirstQuestion_ShouldScoreByTheNewOne()
    {
        var seeded = await SeedQuizAsync();
        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest one", "Ploy");
        await ArriveAsync(seeded, START);
        await SettingsAsync(seeded, QuizRowSeed.Settings with { Scoring = QuizScoringMode.Accuracy });

        var open = await ArriveAndOpenAsync(seeded, Q1);
        await Quiz.AnswerAsync(open.Id, "guest one", 0, 19_000);
        await ArriveAsync(seeded, START);

        var scoring = (await CurrentRunAsync(seeded)).Scoring;
        scoring.ShouldBe(QuizScoringMode.Accuracy);
        var standing = QuizStandings.Of(await CountingAsync(seeded), [new QuizEntrant(player.Id, player.CreatedAt)], scoring).ShouldHaveSingleItem();
        standing.Points.ShouldBe(QuizScoring.Points(QuizScoringMode.Accuracy, 1, 19_000, 20_000));
        standing.Points.ShouldNotBe(QuizScoring.Points(QuizScoringMode.Speed, 1, 19_000, 20_000));
    }

    [Test]
    public async Task Open_WhenAQuestionHasOpenedAlready_ShouldKeepTheRunsScoring()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAndOpenAsync(seeded, Q1);
        await SettingsAsync(seeded, QuizRowSeed.Settings with { Scoring = QuizScoringMode.Accuracy });

        await ArriveAndOpenAsync(seeded, Q2);

        (await CurrentRunAsync(seeded)).Scoring.ShouldBe(QuizScoringMode.Speed);
    }

    [Test]
    public async Task Close_WhenTheRefreshFailsAfterTheCommit_ShouldStayClosedAndStillPublish()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        var published = Publisher.PublishedFor(seeded.DeckId).Count;
        _faults.FailRefresh(seeded.DeckId);

        await Should.ThrowAsync<LiveUnavailableException>(() => RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at)));

        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published + 1);
    }

    [Test]
    public async Task Arrive_WhenPublishingTheLeftSlideFails_ShouldStillPublishTheOneReached()
    {
        var seeded = await SeedQuizAsync();
        await Quiz.QuizAsync(await DbAsync(db => db.Slides.Where(s => s.DeckId == seeded.DeckId && s.Position == seeded.OtherSlide - 1).Select(s => s.Id).SingleAsync()));
        await ArriveAndOpenAsync(seeded, Q1);
        var published = Publisher.PublishedFor(seeded.DeckId).Count;
        _faults.FailSlide(seeded.DeckId, seeded.Slide);

        await Should.ThrowAsync<LiveUnavailableException>(() => ArriveAsync(seeded, Q1, seeded.OtherSlide));

        Publisher.PublishedFor(seeded.DeckId).Skip(published).ShouldBe([seeded.OtherSlide]);
        (await QuizRoundsAsync(seeded)).Count.ShouldBe(2);
    }

    private Task<int> SettingsAsync(SeededPoll seeded, QuizSettings settings)
        => DbAsync(db => db.Polls.Where(p => p.SlideId == seeded.SlideId).ExecuteUpdateAsync(set => set.SetProperty(p => p.Quiz, settings.ToJson())));

    [Test]
    public async Task Open_ShouldLetRenamedGuestsPickAgain()
    {
        var seeded = await SeedQuizAsync();
        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest one", "Calm Badger");
        await DbAsync(db => db.QuizPlayers.Where(p => p.Id == player.Id).ExecuteUpdateAsync(set => set.SetProperty(p => p.Renamed, true)));

        await ArriveAndOpenAsync(seeded, Q1);

        (await DbAsync(db => db.QuizPlayers.AsNoTracking().SingleAsync(p => p.Id == player.Id))).Renamed.ShouldBeFalse();
    }

    [Test]
    public async Task Close_WhenTheNextQuestionIsOnScreen_ShouldBeRefused()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAndOpenAsync(seeded, Q1);
        var first = await AtAsync(seeded, 1);
        await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, first));
        var next = await ArriveAndOpenAsync(seeded, Q2);

        var refused = await Should.ThrowAsync<ConflictException>(() => RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, first)));

        refused.Message.ShouldBe("wrong_phase");
        (await RoundAsync(next.Id)).ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task Replay_ShouldLeaveTheOldAnswersOut()
    {
        var seeded = await SeedQuizAsync();
        await Quiz.PlayerAsync(seeded.SessionId, "guest one", "Ploy");
        await Quiz.PlayerAsync(seeded.SessionId, "guest two", "Noor");
        var first = await ArriveAndOpenAsync(seeded, Q1);
        await Quiz.AnswerAsync(first.Id, "guest one", 0, 1000);
        var at = await AtAsync(seeded, 1);
        await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        var closedRevision = (await CurrentRunAsync(seeded)).Revision;

        await RunAsync(rounds => rounds.ReplayAsync(seeded.DeckId, seeded.Slide, at));
        var whileScheduled = await CountingAsync(seeded);
        var replayRevision = (await CurrentRunAsync(seeded)).Revision;
        Clock.Advance(TimeSpan.FromSeconds(1));
        await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));
        var whileOpen = await CountingAsync(seeded);
        var openRevision = (await CurrentRunAsync(seeded)).Revision;
        var second = await LastRoundAsync(seeded);
        await Quiz.AnswerAsync(second.Id, "guest two", 1, 500);
        await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        var afterwards = await CountingAsync(seeded);

        second.Id.ShouldNotBe(first.Id);
        second.Number.ShouldBe(first.Number + 1);
        whileScheduled.ShouldHaveSingleItem().Answers.Count.ShouldBe(1);
        whileOpen.ShouldBeEmpty();
        var counted = afterwards.ShouldHaveSingleItem().Answers.ShouldHaveSingleItem();
        counted.Value.Pick.ShouldBe(1);
        replayRevision.ShouldBeGreaterThan(closedRevision);
        openRevision.ShouldBeGreaterThan(replayRevision);
        (await CurrentRunAsync(seeded)).Revision.ShouldBeGreaterThan(openRevision);
    }

    [Test]
    public async Task Again_ShouldKeepNamesAndStartPointsAgain()
    {
        var seeded = await SeedQuizAsync();
        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest one", "Ploy");
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await Quiz.AnswerAsync(open.Id, "guest one", 0, 1000);
        await ArriveAsync(seeded, WINNERS + 1);
        var old = await CurrentRunAsync(seeded);
        (await CountingAsync(seeded)).Count.ShouldBe(1);

        await RunAsync(rounds => rounds.AgainAsync(seeded.DeckId, seeded.Slide, new QuizAgainRequest(old.Id.ToString())));

        var run = await CurrentRunAsync(seeded);
        run.Number.ShouldBe(2);
        run.Step.ShouldBe(0);
        (await CountingAsync(seeded)).ShouldBeEmpty();
        var kept = await DbAsync(db => db.QuizPlayers.AsNoTracking().SingleAsync(p => p.SessionId == seeded.SessionId));
        kept.Id.ShouldBe(player.Id);
        kept.Name.ShouldBe("Ploy");
        var second = await Should.ThrowAsync<ConflictException>(() => RunAsync(rounds => rounds.AgainAsync(seeded.DeckId, seeded.Slide, new QuizAgainRequest(old.Id.ToString()))));
        second.Message.ShouldBe("wrong_phase");
    }

    [Test]
    public async Task Again_ShouldPlayItsOwnQuestions()
    {
        var seeded = await SeedQuizAsync();
        var first = await ArriveAndOpenAsync(seeded, Q1);
        await ArriveAsync(seeded, WINNERS);
        await RunAsync(async rounds => await rounds.AgainAsync(seeded.DeckId, seeded.Slide, new QuizAgainRequest((await CurrentRunAsync(seeded)).Id.ToString())));

        await ArriveAsync(seeded, Q1);

        var next = await LastRoundAsync(seeded);
        next.Id.ShouldNotBe(first.Id);
        next.QuizRunId.ShouldBe((await CurrentRunAsync(seeded)).Id);
        next.ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task AddTime_ShouldGiveTenMoreSecondsUntilTheTimeIsUp()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        var time = new QuizTimeRequest(at.Run, at.Question, 10);

        await RunAsync(rounds => rounds.AddTimeAsync(seeded.DeckId, seeded.Slide, time));
        var longer = await RoundAsync(open.Id);
        Clock.Advance(TimeSpan.FromSeconds(31));
        var late = await Should.ThrowAsync<ConflictException>(() => RunAsync(rounds => rounds.AddTimeAsync(seeded.DeckId, seeded.Slide, time)));

        longer.ClosesAt.ShouldBe(open.ClosesAt!.Value.AddSeconds(10));
        longer.LimitMs.ShouldBe(30_000);
        late.Message.ShouldBe("wrong_phase");
        (await RoundAsync(open.Id)).LimitMs.ShouldBe(30_000);
    }

    [Test]
    public async Task AddTime_WhenNotTenSeconds_ShouldBeABadRequest()
    {
        var refused = await Should.ThrowAsync<BadRequestException>(() => RunAsync(rounds => rounds.AddTimeAsync("no deck", 1, new QuizTimeRequest(null, 1, 20))));

        refused.Message.ShouldBe("seconds: must be 10");
    }

    [TestCase("notAQuiz")]
    [TestCase("notLive")]
    [TestCase("elsewhere")]
    [TestCase("noPresentation")]
    [TestCase("otherRun")]
    [TestCase("otherQuestion")]
    [TestCase("noRun")]
    public async Task Start_WhenItIsNotWhatIsOnScreen_ShouldBeRefusedAndWriteNothing(string what)
    {
        var seeded = await SeedQuizAsync(QuizRowSeed.Settings with { Opens = PollOpens.Manual });
        await ArriveAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        var slide = what == "notAQuiz" ? seeded.OtherSlide : seeded.Slide;
        switch (what)
        {
            case "notLive":
                (await EndLiveStatusAsync(seeded)).ShouldBeInRange(200, 299);
                break;
            case "elsewhere":
                Presentations.Set(Realtime.SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
                break;
            case "noPresentation":
                Presentations.Drop(seeded.DeckId);
                break;
            case "otherRun":
                at = at with { Run = Guid.NewGuid().ToString() };
                break;
            case "otherQuestion":
                at = at with { Question = 2 };
                break;
            case "noRun":
                at = at with { Run = null };
                break;
        }
        var published = Publisher.PublishedFor(seeded.DeckId).Count;

        var refused = await Should.ThrowAsync<Exception>(() => RunAsync(rounds => rounds.StartAsync(seeded.DeckId, slide, at)));

        refused.ShouldBeOfType(what == "notAQuiz" ? typeof(NotFoundException) : typeof(ConflictException));
        if (what != "notAQuiz")
        {
            refused.Message.ShouldBe(what == "notLive" ? "not_live" : "wrong_phase");
        }
        (await QuizRoundsAsync(seeded)).ShouldBeEmpty();
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published);
    }

    [TestCase("slots")]
    [TestCase("layout")]
    [TestCase("settings")]
    public async Task Close_WhenTheSlideNoLongerReads_ShouldStillClose(string broken)
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await Quiz.AnswerAsync(open.Id, "guest one", 2, 1000);
        var at = await AtAsync(seeded, 1);
        await BreakAsync(seeded, broken);

        var view = await RoundsAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));

        view.ShouldBeNull();
        var closed = await RoundAsync(open.Id);
        closed.ClosedAt.ShouldNotBeNull();
        closed.Final.ShouldNotBeNull();
        closed.Final.Answered.ShouldBe(1);
        closed.Final.Counts.ShouldBe([0, 0, 1]);
        if (broken != "settings")
        {
            closed.Final.Question.ShouldBe("");
            closed.Final.Options.ShouldBe(["", "", ""]);
        }
    }

    [TestCase("slots")]
    [TestCase("layout")]
    [TestCase("settings")]
    public async Task Leave_WhenTheSlideNoLongerReads_ShouldStillClose(string broken)
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await BreakAsync(seeded, broken);

        await ArriveAsync(seeded, 0, seeded.OtherSlide);

        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
    }

    [TestCase("slots")]
    [TestCase("layout")]
    [TestCase("settings")]
    public async Task EndSession_WhenTheSlideNoLongerReads_ShouldStillClose(string broken)
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await BreakAsync(seeded, broken);

        await RunAsync(rounds => rounds.EndSessionAsync(seeded.DeckId, seeded.SessionId));

        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Arrive_WhenTheOpenQuestionsSlideIsDeleted_ShouldCloseItWithoutPublishingTheDeletedSlide()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await DbAsync(db => db.Slides.Where(s => s.Id == seeded.SlideId).ExecuteUpdateAsync(set => set.SetProperty(s => s.DeletedAt, Clock.GetUtcNow())));
        var published = Publisher.PublishedFor(seeded.DeckId).Count;
        var refreshed = Relay.RefreshedFor(seeded.DeckId);

        await ArriveAsync(seeded, 0, seeded.OtherSlide);

        var closed = await RoundAsync(open.Id);
        closed.ClosedAt.ShouldNotBeNull();
        closed.Final.ShouldNotBeNull().Question.ShouldBe("Who is paged first?");
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published);
        Relay.RefreshedFor(seeded.DeckId).ShouldBe(refreshed + 1);
    }

    private Task<int> BreakAsync(SeededPoll seeded, string what)
        => what switch
        {
            "slots" => DbAsync(db => db.Slides.Where(s => s.Id == seeded.SlideId).ExecuteUpdateAsync(set => set.SetProperty(s => s.SlotsJson, "{\"title\":\"Gone\"}"))),
            "layout" => DbAsync(db => db.Slides.Where(s => s.Id == seeded.SlideId).ExecuteUpdateAsync(set => set.SetProperty(s => s.Layout, "quote"))),
            _ => DbAsync(db => db.Polls.Where(p => p.SlideId == seeded.SlideId).ExecuteUpdateAsync(set => set.SetProperty(p => p.Quiz, "{}"))),
        };

    // What fails, for one deck each: its refresh, or the publish of one of its slides.
    private sealed class Faults
    {
        private string? _refresh;
        private (string Deck, int Slide)? _slide;

        public void FailRefresh(string deckId) => _refresh = deckId;

        public void FailSlide(string deckId, int slide) => _slide = (deckId, slide);

        public Task Refresh(string deckId, Func<Task> act) => deckId == _refresh ? Fail() : act();

        public Task Publish(string deckId, int slide, Func<Task> act) => _slide == (deckId, slide) ? Fail() : act();

        private static Task Fail() => Task.FromException(new LiveUnavailableException("The live store is down.", null));
    }

    private sealed class FaultyPublisher(IPollPublisher inner, Faults faults) : IPollPublisher
    {
        public Task PublishAsync(string deckId, int slide) => faults.Publish(deckId, slide, () => inner.PublishAsync(deckId, slide));
    }

    private sealed class FaultyRelay(IAudienceRelay inner, Faults faults) : IAudienceRelay
    {
        public Task<AudienceState?> CurrentAsync(string deckId, string? language) => inner.CurrentAsync(deckId, language);

        public Task StartedAsync(string deckId) => inner.StartedAsync(deckId);

        public Task EndedAsync(string deckId) => inner.EndedAsync(deckId);

        public Task RefreshAsync(string deckId) => faults.Refresh(deckId, () => inner.RefreshAsync(deckId));
    }
}
