using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime;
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
    private readonly FailingOpeningQuery _openingQuery = new();
    private readonly MovedSlide _moved = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second, _roundWrite, _openingQuery));
        services.AddScoped<IQuizSlides>(provider => new MovingSlides(ActivatorUtilities.CreateInstance<QuizSlides>(provider), _moved));
        services.AddSingleton<IReactions>(_ending);
    }

    [TearDown]
    public void LetGo()
    {
        _roundWrite.Disarm();
        _ending.Release();
        _openingQuery.Fail = false;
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
        // Past the second in which a Start on a ready question is the press that scheduled it.
        Clock.Advance(TimeSpan.FromSeconds(1));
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
            (await DueAsync(rounds => rounds.OpenDueAsync(waiting.Id))).ShouldBe("True");
        }

        var after = (await QuizRoundsAsync(seeded)).ShouldHaveSingleItem();
        after.OpenedAt.ShouldBeNull();
        (after.ClosedAt != null).ShouldBe(write == "open");
        (await CurrentRunAsync(seeded)).Step.ShouldBe(START);
    }

    [Test]
    public async Task CloseDue_WhenTheSessionHasEnded_ShouldStillClose()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        await DbAsync(db => db.AudienceSessions.Where(s => s.Id == seeded.SessionId).ExecuteUpdateAsync(set => set.SetProperty(s => s.EndedAt, Clock.GetUtcNow())));
        Clock.Advance(TimeSpan.FromSeconds(21));

        var changed = await DueAsync(rounds => rounds.CloseDueAsync(open.Id));

        changed.ShouldBe("True");
        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task EndSession_WhenAQuestionOpensBeforeTheSessionHasEnded_ShouldCountWhoWasThere()
    {
        var seeded = await SeedQuizAsync();
        // On the roster as a phone that joined is (the relay is a fake here, so no phone can join).
        await Factory.Services.GetRequiredService<IAudienceRoster>().JoinAsync(seeded.DeckId, seeded.SessionId.ToString(), "guest one", "connection one");
        await ArriveAsync(seeded, START);
        _ending.Hold(seeded.SessionId);
        var end = EndLiveStatusAsync(seeded);
        await _ending.EnteredAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);

        _ending.Release();
        (await end).ShouldBeInRange(200, 299);

        var closed = await RoundAsync(open.Id);
        closed.ClosedAt.ShouldNotBeNull();
        closed.JoinedAtClose.ShouldBe(1);
    }

    [Test]
    public async Task RunDue_WhenTheOpeningQueryFailsAfterAClose_ShouldStillAnnounceTheClose()
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        Clock.Advance(TimeSpan.FromSeconds(21));
        var published = Publisher.PublishedFor(seeded.DeckId).Count;
        var source = Source();
        _openingQuery.Fail = true;

        await Should.ThrowAsync<InvalidDataException>(() => source.RunDueAsync(Clock.GetUtcNow()));

        (await RoundAsync(open.Id)).ClosedAt.ShouldNotBeNull();
        Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published + 1);
    }

    // At ClosesAt there is still time, and the close is not due until half a second later.
    [TestCase(true)]
    [TestCase(false)]
    public async Task AddTime_WhenItMeetsTheDeadline_ShouldAddOrBeRefused(bool timerFirst)
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        Clock.Advance(timerFirst ? TimeSpan.FromSeconds(20) + RoundDeadlines.Grace : TimeSpan.FromSeconds(20));
        Func<Task<string>> timer = () =>
        {
            if (!timerFirst)
            {
                // Due by the old time, while the added time is not yet committed.
                Clock.Advance(RoundDeadlines.Grace);
            }
            return DueAsync(rounds => rounds.CloseDueAsync(open.Id));
        };
        Func<Task<string>> button = () => ActAsync(rounds => rounds.AddTimeAsync(seeded.DeckId, seeded.Slide, new QuizTimeRequest(at.Run, at.Question, 10)));

        var (first, second) = await RaceAsync(seeded, timerFirst ? timer : button, timerFirst ? button : timer);

        first.ShouldBe(timerFirst ? "True" : "done");
        second.ShouldBe(timerFirst ? "wrong_phase" : "False");
        var after = await RoundAsync(open.Id);
        (after.ClosedAt != null).ShouldBe(timerFirst);
        after.LimitMs.ShouldBe(timerFirst ? 20_000 : 30_000);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Replay_WhenItMeetsAMove_ShouldLeaveNothingUnclosedBehind(bool replayFirst)
    {
        var seeded = await SeedQuizAsync();
        var open = await ArriveAndOpenAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        Func<Task<string>> replay = () => ActAsync(rounds => rounds.ReplayAsync(seeded.DeckId, seeded.Slide, at));
        Func<Task<string>> move = async () =>
        {
            await ArriveAsync(seeded, Q2);
            return "moved";
        };

        var (first, second) = await RaceAsync(seeded, replayFirst ? replay : move, replayFirst ? move : replay);

        (replayFirst ? first : second).ShouldBe(replayFirst ? "done" : "wrong_phase");
        var rounds = await QuizRoundsAsync(seeded);
        rounds.Where(r => r.ClosedAt == null).ShouldHaveSingleItem().Question.ShouldBe(2);
        rounds.Count.ShouldBe(replayFirst ? 3 : 2);
        (await CountingAsync(seeded)).ShouldHaveSingleItem();
        (await RoundAsync(open.Id)).Final.ShouldNotBeNull();
    }

    [Test]
    public async Task OpenDue_WhenAnotherSlideIsFoundAtItsNumber_ShouldWaitForTheNextTurn()
    {
        var seeded = await SeedQuizAsync();
        await ArriveAsync(seeded, Q1);
        var round = await LastRoundAsync(seeded);
        Clock.Advance(TimeSpan.FromSeconds(3));
        _moved.DeckId = seeded.DeckId;

        var first = await DueAsync(rounds => rounds.OpenDueAsync(round.Id));
        var meanwhile = await RoundAsync(round.Id);
        _moved.DeckId = null;
        var second = await DueAsync(rounds => rounds.OpenDueAsync(round.Id));

        first.ShouldBe("False");
        meanwhile.OpenedAt.ShouldBeNull();
        meanwhile.ClosedAt.ShouldBeNull();
        second.ShouldBe("True");
        (await RoundAsync(round.Id)).OpenedAt.ShouldNotBeNull();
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

    // The query for the scheduled rounds that are due, failing as a database that doesn't answer does.
    private sealed class FailingOpeningQuery : DbCommandInterceptor
    {
        public bool Fail { get; set; }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
            => Fail && command.CommandText.Contains("\"OpensAt\" IS NOT NULL", StringComparison.Ordinal)
                ? throw new InvalidDataException("The database did not answer.")
                : ValueTask.FromResult(result);
    }

    // The deck whose quiz is read as another slide's, as after a move between the two reads.
    private sealed class MovedSlide
    {
        public string? DeckId { get; set; }
    }

    private sealed class MovingSlides(IQuizSlides inner, MovedSlide moved) : IQuizSlides
    {
        public async Task<QuizSlide?> FindAsync(string deckId, int slide)
        {
            var found = await inner.FindAsync(deckId, slide);
            return found != null && deckId == moved.DeckId
                ? found with { Slide = new Slide { Id = Guid.NewGuid(), DeckId = deckId, Layout = found.Slide.Layout, SlotsJson = found.Slide.SlotsJson } }
                : found;
        }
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
