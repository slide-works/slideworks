using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz's arrival observer over the real IQuizRounds (C7): states are delivered as the registry delivers them, in any
// order, and the rows are read back. The presenter's position is SettablePresentations'. QuizRoundFixture's fakes stand for
// the views, the publisher and the relay.
[TestFixture]
[CancelAfter(120000)]
public class QuizArrivalTests : QuizRoundFixture
{
    private const int MOVES = 24;

    private static readonly TimeSpan _bound = TimeSpan.FromSeconds(60);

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
        var observer = Factory.Services.GetRequiredService<QuizArrivalObserver>();

        var (step, waiting) = await ChurnAsync(quiz, () => observer);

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

        var (step, waiting) = await ChurnAsync(quiz, Instance);

        step.ShouldBe(Q3);
        waiting.ShouldBe([3]);
    }

    [Test]
    public async Task Arrive_WhenThePresenterMovedOnBeforeTheDecksLock_ShouldDoNothing()
    {
        var quiz = await SeedQuizAsync();
        await NotifyAsync(Set(quiz, START, seq: 1));
        var stale = Set(quiz, Q1, seq: 2);
        // The quiz's observer alone, so that the read the hook follows is its own.
        var observer = Factory.Services.GetRequiredService<QuizArrivalObserver>();
        // The registry changes just after the observer read it.
        Presentations.AfterNextGet(_ =>
        {
            Set(quiz, Q3, seq: 3);
            return Task.CompletedTask;
        });

        await observer.OnChangedAsync(stale);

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

    // The presentation was on the quiz before there was a session, so no signal will come for it.
    [Test]
    public async Task GoLive_WhenTheQuizIsAlreadyOnScreen_ShouldMakeItsRun()
    {
        var quiz = await SeedQuizAsync();
        (await EndLiveStatusAsync(quiz)).ShouldBe(204);
        Set(quiz, Q1, seq: 2);

        (await Client.PostAsync($"/api/decks/{quiz.DeckId}/live", null)).EnsureSuccessStatusCode();

        var run = await DbAsync(db => db.QuizRuns.AsNoTracking().SingleAsync(r => r.SlideId == quiz.SlideId));
        run.Step.ShouldBe(Q1);
        run.SessionId.ShouldNotBe(quiz.SessionId);
        (await DbAsync(db => db.PollRounds.CountAsync(r => r.QuizRunId == run.Id && r.ClosedAt == null))).ShouldBe(1);
    }

    [Test]
    public async Task Arrive_WhenTheRuleFails_ShouldNotThrowAndTheNextSignalSavesTheStep()
    {
        var quiz = await SeedQuizAsync();
        var observer = Instance(new FailingLocks());

        await Should.NotThrowAsync(() => observer.OnChangedAsync(Set(quiz, Q1, seq: 1)));
        (await DbAsync(db => db.QuizRuns.CountAsync(r => r.SessionId == quiz.SessionId))).ShouldBe(0);

        await NotifyAsync(State(quiz, Q1, seq: 1));
        (await CurrentRunAsync(quiz)).Step.ShouldBe(Q1);
    }

    // A deck without a quiz takes neither the arrival lock nor the deck's.
    [Test]
    public async Task Arrive_WhenTheDeckHasNoQuiz_ShouldTakeNoLock()
    {
        var poll = await SeedPollAsync();
        var locks = new FailingLocks();

        await Instance(locks).OnChangedAsync(SettablePresentations.At(poll.DeckId, poll.Slide));
        locks.Asked.ShouldBe(0);

        await Quiz.QuizAsync(poll.SlideId);
        await Instance(locks).OnChangedAsync(SettablePresentations.At(poll.DeckId, poll.Slide));
        locks.Asked.ShouldBe(1);
    }

    // The run's step and the questions with a round unclosed, once every signal has been handled.
    private async Task<(int Step, int?[] Unclosed)> ChurnAsync(SeededPoll quiz, Func<QuizArrivalObserver> observer)
    {
        int[] visited = [START, Q1, Q2, BOARD];
        var signals = new List<Task>();
        for (var i = 0; i < MOVES; i++)
        {
            var state = Set(quiz, visited[i % visited.Length], seq: i + 1);
            signals.Add(Task.Run(() => observer().OnChangedAsync(state)));
        }
        var last = Set(quiz, Q3, seq: MOVES + 1);
        signals.Add(Task.Run(() => observer().OnChangedAsync(last)));
        var all = Task.WhenAll(signals);

        (await Task.WhenAny(all, Task.Delay(_bound))).ShouldBe(all, "the arrivals did not all finish within the bound");
        await all;

        var run = await DbAsync(db => db.QuizRuns.AsNoTracking().SingleAsync(r => r.SessionId == quiz.SessionId));
        return (run.Step, [.. (await QuizRoundsAsync(quiz)).Where(r => r.ClosedAt == null).Select(r => r.Question)]);
    }

    private QuizArrivalObserver Instance() => Instance(new NoLocks());

    private QuizArrivalObserver Instance(ILiveLocks locks)
        => new(Factory.Services.GetRequiredService<IServiceScopeFactory>(), locks, NullLogger<QuizArrivalObserver>.Instance);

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

    private sealed class FailingLocks : ILiveLocks
    {
        public int Asked { get; private set; }

        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            Asked++;
            throw new LiveUnavailableException($"No lock {name}.", null);
        }
    }
}
