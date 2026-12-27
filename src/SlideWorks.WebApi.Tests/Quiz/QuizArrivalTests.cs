using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz's arrival observer over the real IQuizRounds (C7): states are delivered as the registry delivers them, in any
// order, and the rows are read back. The presenter's position is SettablePresentations'. QuizRoundFixture's fakes stand for
// the views, the publisher and the relay.
[TestFixture]
[CancelAfter(120000)]
public class QuizArrivalTests : QuizRoundFixture
{
    private const int MOVES = 24;

    private const string LOCKS = "locks";

    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(60);

    private readonly ILiveLocks _locks = new NoLocks();
    private readonly CallCounter _publishes = new();
    private readonly HashSet<string> _failing = [];

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.AddSingleton<IPollPublisher>(provider => new WatchedPublisher(provider.GetRequiredService<FakePollPublisher>(), _publishes, _failing));
    }

    [Test]
    public async Task Arrive_WhenStatesLandOutOfOrder_ShouldEndOnTheCurrentStep()
    {
        var quiz = await SeedQuizAsync();
        var first = State(quiz, Q1, seq: 1);
        var second = State(quiz, Q2, seq: 2);
        Presentations.Set(second);

        await NotifyAsync(second);
        await NotifyAsync(first);

        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q2);
        var round = (await QuizRoundsAsync(quiz)).ShouldHaveSingleItem();
        (round.Question, round.ClosedAt).ShouldBe((2, null));
    }

    // Many moves at once, their signals running concurrently: the run ends on the last position, with only its question waiting.
    [Test]
    [Repeat(5)]
    public async Task Arrive_WhenManyMovesLandAtOnce_ShouldEndOnTheLastOne()
    {
        var quiz = await SeedQuizAsync();
        var arrivals = Factory.Services.GetRequiredService<QuizArrivals>();

        var (step, waiting) = await ChurnAsync(quiz, () => arrivals);

        step.ShouldBe(Q3);
        waiting.ShouldBe([3]);
    }

    // Two instances whose live locks don't hold each other off, as after a lapsed lease: the deck's lock and the position read
    // under it still keep an old position from landing on a newer one.
    [Test]
    [Repeat(5)]
    public async Task Arrive_WhenTwoInstancesHoldTheArrivalLockAtOnce_ShouldEndOnTheLastMove()
    {
        var quiz = await SeedQuizAsync();

        var (step, waiting) = await ChurnAsync(quiz, () => Instance(_locks));

        step.ShouldBe(Q3);
        waiting.ShouldBe([3]);
    }

    [Test]
    public async Task Arrive_WhenThePresenterMovedOnBeforeTheDecksLock_ShouldDoNothing()
    {
        var quiz = await SeedQuizAsync();
        await NotifyAsync(Set(quiz, START, seq: 1));
        Set(quiz, Q1, seq: 2);
        // The quiz's arrivals alone, so that the read the hook follows is its own.
        var arrivals = Factory.Services.GetRequiredService<QuizArrivals>();
        // The registry changes just after the observer read it.
        Presentations.AfterNextGet(_ =>
        {
            Set(quiz, Q3, seq: 3);
            return Task.CompletedTask;
        });

        await arrivals.ArriveAsync(quiz.DeckId);

        (await CurrentRunAsync(quiz)).Step.ShouldBe(START);
        (await QuizRoundsAsync(quiz)).ShouldBeEmpty();

        await NotifyAsync(State(quiz, Q3, seq: 3));
        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q3);
    }

    [Test]
    public async Task Arrive_WhenNotLive_ShouldDoNothing()
    {
        var quiz = await SeedQuizAsync();
        await NotifyAsync(Set(quiz, Q1, seq: 1));
        (await EndLiveStatusAsync(quiz)).ShouldBe(204);
        var before = await QuizRoundsAsync(quiz);

        await NotifyAsync(Set(quiz, Q3, seq: 2));

        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q1);
        (await QuizRoundsAsync(quiz)).Count.ShouldBe(before.Count);
    }

    [Test]
    public async Task Arrive_WhenThereIsNoPresentation_ShouldDoNothing()
    {
        var quiz = await SeedQuizAsync();
        Presentations.Drop(quiz.DeckId);

        await NotifyAsync(State(quiz, Q1, seq: 1));

        (await DbAsync(db => db.QuizRuns.CountAsync(r => r.SessionId == quiz.SessionId))).ShouldBe(0);
    }

    [Test]
    public async Task Arrive_WhenTheRoomLeavesAnOpenQuestion_ShouldCloseItAndNotReopenIt()
    {
        var quiz = await SeedQuizAsync();
        var round = await ArriveAndOpenAsync(quiz, Q1);

        await NotifyAsync(Set(quiz, START, seq: 2, slide: quiz.OtherSlide));
        await NotifyAsync(Set(quiz, Q1, seq: 3));

        (await RoundAsync(round.Id)).ClosedAt.ShouldNotBeNull();
        (await QuizRoundsAsync(quiz)).Count.ShouldBe(1);
    }

    [Test]
    public async Task Arrive_WhenItFailsBeforeTheCommit_ShouldSaveTheStepWithNoNewSignal()
    {
        var quiz = await SeedQuizAsync();
        var arrivals = Instance(new CountedLocks(_locks, failures: 1));

        Set(quiz, Q1, seq: 1);
        await arrivals.ArriveAsync(quiz.DeckId);
        (await DbAsync(db => db.QuizRuns.CountAsync(r => r.SessionId == quiz.SessionId))).ShouldBe(0);
        Clock.Advance(QuizArrivals.Retries[0]);
        await _publishes.WhenCalledAsync(quiz.DeckId, 2);

        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q1);
    }

    // The step is saved and the round closed, so nothing is changed any more when the arrival is tried again.
    [Test]
    public async Task Arrive_WhenPublishingFailsAfterTheCommit_ShouldPublishTheSlideLeftAndTheOneOnScreenWithNoNewSignal()
    {
        var quiz = await SeedQuizAsync();
        await ArriveAndOpenAsync(quiz, Q1);
        var publishedBefore = Publisher.PublishedFor(quiz.DeckId).Count;
        var calls = _publishes.CallsFor(quiz.DeckId);
        _failing.Add(quiz.DeckId);

        Set(quiz, START, seq: 2, slide: quiz.OtherSlide);
        await Factory.Services.GetRequiredService<QuizArrivals>().ArriveAsync(quiz.DeckId);
        Publisher.PublishedFor(quiz.DeckId).Count.ShouldBe(publishedBefore);
        _failing.Remove(quiz.DeckId);
        Clock.Advance(QuizArrivals.Retries[0]);
        await _publishes.WhenCalledAsync(quiz.DeckId, calls + 3);

        Publisher.PublishedFor(quiz.DeckId).Skip(publishedBefore).ShouldBe([quiz.Slide, quiz.OtherSlide]);
    }

    [Test]
    public async Task Arrive_WhenTheRoomMovedOnBeforeTheRetry_ShouldArriveAtTheNewerStep()
    {
        var quiz = await SeedQuizAsync();
        var arrivals = Instance(new CountedLocks(_locks, failures: 1));
        Set(quiz, Q1, seq: 1);
        await arrivals.ArriveAsync(quiz.DeckId);
        Set(quiz, Q2, seq: 2);
        await arrivals.ArriveAsync(quiz.DeckId);
        var calls = _publishes.CallsFor(quiz.DeckId);

        Clock.Advance(QuizArrivals.Retries[0]);
        await _publishes.WhenCalledAsync(quiz.DeckId, calls + 1);

        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q2);
        (await QuizRoundsAsync(quiz)).ShouldHaveSingleItem().Question.ShouldBe(2);
    }

    [Test]
    public async Task Arrive_WhenEveryTryFails_ShouldStopAfterTheLastRetry()
    {
        var quiz = await SeedQuizAsync();
        var locks = new CountedLocks(_locks, failures: int.MaxValue);
        var arrivals = Instance(locks);
        Set(quiz, Q1, seq: 1);

        await arrivals.ArriveAsync(quiz.DeckId);
        for (var retry = 0; retry < QuizArrivals.Retries.Count; retry++)
        {
            Clock.Advance(QuizArrivals.Retries[retry]);
            await locks.Asked.WhenCalledAsync(LOCKS, retry + 2);
        }
        Clock.Advance(TimeSpan.FromMinutes(1));
        await arrivals.StopAsync(CancellationToken.None);

        locks.Asked.CallsFor(LOCKS).ShouldBe(QuizArrivals.Retries.Count + 1);
    }

    [Test]
    public async Task Arrive_WhenItTakesLong_ShouldLetTheMoveGoAndFinishByItself()
    {
        var quiz = await SeedQuizAsync();
        var held = new HeldLocks(_locks);
        var arrivals = Instance(held);
        Set(quiz, Q1, seq: 1);

        var move = arrivals.ArriveAsync(quiz.DeckId);
        await held.AskedAsync();
        move.IsCompleted.ShouldBeFalse();
        Clock.Advance(QuizArrivals.Wait);
        await Bounded.AwaitAsync(move, "the move");
        (await DbAsync(db => db.QuizRuns.CountAsync(r => r.SessionId == quiz.SessionId))).ShouldBe(0);
        held.Release();
        await arrivals.StopAsync(CancellationToken.None);

        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q1);
    }

    // A deck without a quiz takes neither the arrival lock nor the deck's.
    [Test]
    public async Task Arrive_WhenTheDeckHasNoQuiz_ShouldTakeNoLock()
    {
        var poll = await SeedPollAsync();
        var locks = new CountedLocks(_locks, failures: 0);

        await Instance(locks).ArriveAsync(poll.DeckId);
        locks.Asked.CallsFor(LOCKS).ShouldBe(0);

        await Quiz.QuizAsync(poll.SlideId);
        await Instance(locks).ArriveAsync(poll.DeckId);
        locks.Asked.CallsFor(LOCKS).ShouldBe(1);
    }

    // The run's step and the questions with a round unclosed, once every signal has been handled.
    private async Task<(int Step, int?[] Unclosed)> ChurnAsync(SeededPoll quiz, Func<QuizArrivals> arrivals)
    {
        int[] visited = [START, Q1, Q2, BOARD];
        var signals = new List<Task>();
        for (var i = 0; i < MOVES; i++)
        {
            Set(quiz, visited[i % visited.Length], seq: i + 1);
            signals.Add(Task.Run(() => arrivals().ArriveAsync(quiz.DeckId)));
        }
        Set(quiz, Q3, seq: MOVES + 1);
        signals.Add(Task.Run(() => arrivals().ArriveAsync(quiz.DeckId)));
        var all = Task.WhenAll(signals);

        (await Task.WhenAny(all, Task.Delay(_bound))).ShouldBe(all, "the arrivals did not all finish within the bound");
        await all;

        var run = await DbAsync(db => db.QuizRuns.AsNoTracking().SingleAsync(r => r.SessionId == quiz.SessionId));
        return (run.Step, [.. (await QuizRoundsAsync(quiz)).Where(r => r.ClosedAt == null).Select(r => r.Question)]);
    }

    // An instance of its own, as another pod has, with these live locks.
    private QuizArrivals Instance(ILiveLocks locks)
        => new(Factory.Services.GetRequiredService<IServiceScopeFactory>(), locks, Clock, NullLogger<QuizArrivals>.Instance);

    private static PresentationState State(SeededPoll quiz, int step, long seq, int? slide = null)
        => SettablePresentations.At(quiz.DeckId, slide ?? quiz.Slide, step, seq: seq);

    private PresentationState Set(SeededPoll quiz, int step, long seq, int? slide = null)
    {
        var state = State(quiz, step, seq, slide);
        Presentations.Set(state);
        return state;
    }

    // What the registry does after it releases its lock: tell every observer, in turn, about one state.
    private async Task NotifyAsync(PresentationState state)
    {
        foreach (var observer in Factory.Services.GetServices<IPresentationObserver>())
        {
            await observer.OnChangedAsync(state);
        }
    }

    private sealed class NoLocks : ILiveLocks
    {
        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default) => Task.FromResult<IAsyncDisposable>(new Held());

        private sealed class Held : IAsyncDisposable
        {
            public ValueTask DisposeAsync() => ValueTask.CompletedTask;
        }
    }

    // Counts what is asked for, and refuses the first ones.
    private sealed class CountedLocks(ILiveLocks inner, int failures) : ILiveLocks
    {
        public CallCounter Asked { get; } = new();

        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            Asked.Record(LOCKS);
            return Asked.CallsFor(LOCKS) <= failures
                ? throw new LiveUnavailableException($"No lock {name}.", null)
                : inner.AcquireAsync(name, ct);
        }
    }

    // Holds every lock back until Release.
    private sealed class HeldLocks(ILiveLocks inner) : ILiveLocks
    {
        private readonly TaskCompletionSource _asked = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _released = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task AskedAsync() => Bounded.AwaitAsync(_asked.Task, "the lock");

        public void Release() => _released.TrySetResult();

        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            _asked.TrySetResult();
            await _released.Task;
            return await inner.AcquireAsync(name, ct);
        }
    }

    // The fake publisher, with every call counted and a deck's calls made to fail.
    private sealed class WatchedPublisher(FakePollPublisher inner, CallCounter calls, HashSet<string> failing) : IPollPublisher
    {
        public async Task PublishAsync(string deckId, int slide)
        {
            var fails = failing.Contains(deckId);
            if (!fails)
            {
                await inner.PublishAsync(deckId, slide);
            }
            calls.Record(deckId, fails);
            if (fails)
            {
                throw new LiveUnavailableException("The publish failed.", null);
            }
        }
    }
}
