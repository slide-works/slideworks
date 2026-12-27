using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz's deadlines, and everything that races another (C1, C7): two presenters, the clock against a button or an
// arrival, and the end of the talk against each. A race holds the first racer inside its transaction, after it wrote a
// round, until the second has asked for the deck's lock (Postgres) or begun its transaction (SQLite).
[TestFixture]
public class QuizRoundDeadlineTests : QuizRoundFixture
{
    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _second = new();
    private readonly WriteHold _roundWrite = new(
        sql => WriteHold.Writes("INSERT", "PollRounds")(sql) || WriteHold.Writes("UPDATE", "PollRounds")(sql));

    private readonly EndingHold _ending = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second, _roundWrite));
        services.AddSingleton<IReactions>(_ending);
    }

    [TearDown]
    public void LetGo()
    {
        _roundWrite.Disarm();
        _ending.Release();
    }

    [Test]
    public async Task Deadlines_ShouldOpenAtOpensAtAndCloseHalfASecondAfterClosesAt()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var source = Source();
        var opensAt = (await LastRoundAsync(seeded)).OpensAt!.Value;
        var next = await source.NextAsync();
        await source.RunDueAsync(opensAt.AddMilliseconds(-1));
        var early = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(3));
        var published = Publisher.PublishedFor(seeded.DeckId).Count;

        await source.RunDueAsync(Clock.GetUtcNow());
        var open = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(20) + RoundDeadlines.Grace - TimeSpan.FromMilliseconds(1));
        await source.RunDueAsync(Clock.GetUtcNow());
        var inGrace = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromMilliseconds(1));
        await source.RunDueAsync(Clock.GetUtcNow());

        next.ShouldNotBeNull().ShouldBeLessThanOrEqualTo(opensAt);
        early.OpenedAt.ShouldBeNull();
        open.OpenedAt.ShouldNotBeNull();
        inGrace.ClosedAt.ShouldBeNull();
        (await LastRoundAsync(seeded)).ClosedAt.ShouldNotBeNull();
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published + 2);
        (await OpenedInTheLogAsync(seeded, "closed quiz question 1 on slide 2 when time ran out")).ShouldBe(1);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Open_WhenTheTimerAndTheButtonMeet_ShouldOpenOnce(bool timerFirst)
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var round = await LastRoundAsync(seeded);
        var at = await AtAsync(seeded, 1);
        var revision = (await CurrentRunAsync(seeded)).Revision;
        Clock.Advance(TimeSpan.FromSeconds(3));
        Func<Task<string>> timer = () => DueAsync(rounds => rounds.OpenDueAsync(round.Id));
        Func<Task<string>> button = () => ActAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));

        var (first, second) = await RaceAsync(seeded, timerFirst ? timer : button, timerFirst ? button : timer);

        first.ShouldBe(timerFirst ? "True" : "done");
        second.ShouldBe(timerFirst ? "wrong_phase" : "False");
        var open = (await QuizRoundsAsync(seeded)).ShouldHaveSingleItem();
        open.OpenedAt.ShouldNotBeNull();
        open.ClosedAt.ShouldBeNull();
        (await CurrentRunAsync(seeded)).Revision.ShouldBe(revision + 1);
    }

    [TestCase("close")]
    [TestCase("start")]
    [TestCase("replay")]
    [TestCase("again")]
    public async Task Action_WhenTwoPressAtOnce_ShouldActOnceAndRefuseTheOther(string action)
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        if (action != "start")
        {
            await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));
        }
        if (action == "replay")
        {
            await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        }
        if (action == "again")
        {
            await ArriveAsync(seeded, WINNERS);
        }
        Func<Task<string>> press = () => ActAsync(rounds => action switch
        {
            "close" => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at),
            "start" => (Task)rounds.StartAsync(seeded.DeckId, seeded.Slide, at),
            "replay" => rounds.ReplayAsync(seeded.DeckId, seeded.Slide, at),
            _ => rounds.AgainAsync(seeded.DeckId, seeded.Slide, new QuizAgainRequest(at.Run)),
        });

        // Again writes no round when none is unclosed, so it is held at none; the lock is all that orders the two.
        var (first, second) = action == "again" ? await TogetherAsync(press, press) : await RaceAsync(seeded, press, press);

        new[] { first, second }.Order().ShouldBe(["done", "wrong_phase"]);
        (await DbAsync(db => db.QuizRuns.CountAsync(r => r.SessionId == seeded.SessionId))).ShouldBe(action == "again" ? 2 : 1);
        (await QuizRoundsAsync(seeded)).Count.ShouldBe(action == "replay" ? 2 : 1);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Close_WhenTheDeadlineAndTheButtonMeet_ShouldCloseOnce(bool timerFirst)
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        Clock.Advance(TimeSpan.FromSeconds(21));
        Func<Task<string>> timer = () => DueAsync(rounds => rounds.CloseDueAsync(open.Id));
        Func<Task<string>> button = () => ActAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));

        var (first, second) = await RaceAsync(seeded, timerFirst ? timer : button, timerFirst ? button : timer);

        first.ShouldBe(timerFirst ? "True" : "done");
        second.ShouldBe(timerFirst ? "wrong_phase" : "False");
        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
        (await OpenedInTheLogAsync(seeded, "closed quiz question")).ShouldBe(1);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Open_WhenItMeetsAnArrivalElsewhere_ShouldLeaveNothingUnclosed(bool timerFirst)
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var round = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(3));
        Func<Task<string>> timer = () => DueAsync(rounds => rounds.OpenDueAsync(round.Id));
        Func<Task<string>> arrival = () => ActAsync(rounds => rounds.ArriveAsync(seeded.DeckId, seeded.OtherSlide, 0));

        var (first, second) = await RaceAsync(seeded, timerFirst ? timer : arrival, timerFirst ? arrival : timer);

        (timerFirst ? first : second).ShouldBe(timerFirst ? "True" : "False");
        var left = await RoundAsync(round.Id);
        left.ClosedAt.ShouldNotBeNull();
        (left.OpenedAt != null).ShouldBe(timerFirst);
        (left.Final != null).ShouldBe(timerFirst);
    }

    [Test]
    public async Task EndSession_WhenAQuestionIsOpen_ShouldCloseIt()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await Quiz.AnswerAsync(open.Id, "guest one", 0, 1000);

        var status = await EndLiveStatusAsync(seeded);

        status.ShouldBeInRange(200, 299);
        var closed = await RoundAsync(open.Id);
        closed.ClosedAt.ShouldNotBeNull();
        closed.Final.ShouldNotBeNull().Counts.ShouldBe([1, 0, 0]);
    }

    [Test]
    public async Task EndSession_DuringGetReady_ShouldDropTheRound()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);

        await EndLiveStatusAsync(seeded);

        var dropped = await LastRoundAsync(seeded);
        dropped.ClosedAt.ShouldNotBeNull();
        dropped.OpenedAt.ShouldBeNull();
        dropped.Final.ShouldBeNull();
    }

    // The end holds after its first look for a quiz round, while the session is still live.
    [TestCase("arrive")]
    [TestCase("start")]
    public async Task EndSession_WhenAQuestionIsScheduledBeforeTheSessionHasEnded_ShouldStillDropIt(string how)
    {
        var seeded = await SeedQuizAsync(how == "start" ? QuizRowSeed.Settings with { Opens = SlideWorks.Core.Polls.PollOpens.Manual } : null);
        await ArriveAsync(seeded, START);
        var at = await AtAsync(seeded, 1);
        _ending.Hold(seeded.SessionId);
        var end = EndLiveStatusAsync(seeded);
        await _ending.EnteredAsync();

        await ArriveAsync(seeded, Q1);
        if (how == "start")
        {
            await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));
        }
        var meanwhile = await LastRoundAsync(seeded);
        _ending.Release();
        (await end).ShouldBeInRange(200, 299);

        meanwhile.ClosedAt.ShouldBeNull();
        (await LastRoundAsync(seeded)).ClosedAt.ShouldNotBeNull();
    }

    [TestCase("arrive")]
    [TestCase("open")]
    [TestCase("close")]
    public async Task EndSession_WhenItMeetsAWrite_ShouldLeaveNothingUnclosed(string write)
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, write == "arrive" ? START : Q1);
        var rounds = await QuizRoundsAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(3));
        if (write == "close")
        {
            (await DueAsync(quiz => quiz.OpenDueAsync(rounds[0].Id))).ShouldBe("True");
            Clock.Advance(TimeSpan.FromSeconds(21));
        }
        Func<Task<string>> racer = write switch
        {
            "arrive" => () => ActAsync(quiz => quiz.ArriveAsync(seeded.DeckId, seeded.Slide, Q1)),
            "open" => () => DueAsync(quiz => quiz.OpenDueAsync(rounds[0].Id)),
            _ => () => DueAsync(quiz => quiz.CloseDueAsync(rounds[0].Id)),
        };

        var (_, status) = await RaceAsync(seeded, racer, async () => (await EndLiveStatusAsync(seeded)).ToString());

        status.ShouldBe("204");
        var after = (await QuizRoundsAsync(seeded)).ShouldHaveSingleItem();
        after.ClosedAt.ShouldNotBeNull();
        (await OpenedInTheLogAsync(seeded, "closed quiz question")).ShouldBe(write == "arrive" ? 0 : 1);
    }

    [TestCase("arrive")]
    [TestCase("open")]
    public async Task Write_AfterTheSessionEnded_ShouldDoNothing(string write)
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, START);
        var run = await CurrentRunAsync(seeded);
        var waiting = await Quiz.ScheduledAsync(run, 1, Clock.GetUtcNow());
        await DbAsync(db => db.AudienceSessions.Where(s => s.Id == seeded.SessionId).ExecuteUpdateAsync(set => set.SetProperty(s => s.EndedAt, Clock.GetUtcNow())));

        if (write == "arrive")
        {
            await ArriveAsync(seeded, Q2);
        }
        else
        {
            (await DueAsync(rounds => rounds.OpenDueAsync(waiting.Id))).ShouldBe("False");
        }

        (await QuizRoundsAsync(seeded)).ShouldHaveSingleItem().OpenedAt.ShouldBeNull();
        (await CurrentRunAsync(seeded)).Step.ShouldBe(START);
    }

    [Test]
    public async Task Restart_WithAQuestionOpen_ShouldCloseItWhenItsTimeIsUp()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        // A restart drops the presentation, and the new process's source has run nothing yet.
        Presentations.Drop(seeded.DeckId);
        Clock.Advance(TimeSpan.FromMinutes(5));
        var source = Source();
        var next = await source.NextAsync();

        await source.RunDueAsync(Clock.GetUtcNow());

        next.ShouldNotBeNull().ShouldBeLessThanOrEqualTo(open.ClosesAt!.Value + RoundDeadlines.Grace);
        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task OpenDue_WhenTheSettingsCannotBeRead_ShouldDropTheRound()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var round = await LastRoundAsync(seeded);
        await DbAsync(db => db.Polls.Where(p => p.SlideId == seeded.SlideId).ExecuteUpdateAsync(set => set.SetProperty(p => p.Quiz, "{}")));
        Clock.Advance(TimeSpan.FromSeconds(3));

        var changed = await DueAsync(rounds => rounds.OpenDueAsync(round.Id));

        changed.ShouldBe("True");
        var dropped = await RoundAsync(round.Id);
        dropped.ClosedAt.ShouldNotBeNull();
        dropped.OpenedAt.ShouldBeNull();
    }

    private QuizDeadlineSource Source() => ActivatorUtilities.CreateInstance<QuizDeadlineSource>(Factory.Services);

    private async Task<string> DueAsync(Func<IQuizRounds, Task<bool>> act) => (await RoundsAsync(act)).ToString();

    // "done", or the code it was refused with.
    private async Task<string> ActAsync(Func<IQuizRounds, Task> act)
    {
        try
        {
            await RunAsync(act);
            return "done";
        }
        catch (ConflictException refused)
        {
            return refused.Message;
        }
    }

    private static async Task<(string First, string Second)> TogetherAsync(Func<Task<string>> first, Func<Task<string>> second)
    {
        var both = Task.WhenAll(Task.Run(first), Task.Run(second));
        await Bounded.AwaitAsync(both, "both racers");
        var results = await both;
        return (results[0], results[1]);
    }

    private async Task<(string First, string Second)> RaceAsync(SeededPoll seeded, Func<Task<string>> first, Func<Task<string>> second)
    {
        _locks.Watch(SlideWorks.WebApi.Features.Polls.Polls.DeckLock(seeded.DeckId));
        // The first racer's lock request is one of the two the watch counts.
        _second.Reset();
        _roundWrite.Arm(TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted);
        var one = Task.Run(first);
        await Bounded.AwaitAsync(_roundWrite.Engaged, "the first racer's write");
        var two = Task.Run(second);
        await Bounded.AwaitAsync(Task.WhenAll(one, two), "the race");
        _roundWrite.Disarm();
        return (await one, await two);
    }

    // IReactions, which LiveCommands.EndAsync calls after its first quiz call and before it ends the session: holds the end
    // there for one session.
    private sealed class EndingHold : IReactions
    {
        private Guid _held;
        private Gate _gate = new();

        public void Hold(Guid sessionId)
        {
            _gate = new Gate();
            _gate.Arm(sessionId.ToString());
            _held = sessionId;
        }

        public Task EnteredAsync() => _gate.EnteredAsync();

        public void Release() => _gate.Release();

        public Task<ReactionResult> TapAsync(string code, string guestId, string? emoji) => throw new NotSupportedException();

        public Task<ReactionCounts> TotalsAsync(Guid sessionId) => throw new NotSupportedException();

        public Task EndSessionAsync(Guid sessionId) => sessionId == _held ? _gate.PassAsync(sessionId.ToString()) : Task.CompletedTask;
    }
}
