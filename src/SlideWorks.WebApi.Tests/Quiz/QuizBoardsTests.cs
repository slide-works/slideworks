using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// The standings that everyone reads (C9). A load is the only thing that reads a run's answers, so counting those reads
// counts the times the standings were worked out.
[TestFixture]
[CancelAfter(120000)]
public class QuizBoardsTests : PollTestFixture
{
    private readonly AnswerReads _reads = new();

    private IQuizBoards Boards => Factory.Services.GetRequiredService<IQuizBoards>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizRounds.AddTo(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_reads));
    }

    [Test]
    public async Task Of_WhenAThousandAskAtOnce_ShouldWorkItOutOnce()
    {
        var (quiz, ploy, noor) = await PlayedAsync();
        _reads.Reset();

        var all = await Task.WhenAll(Enumerable.Range(0, 1000).Select(_ => Task.Run(() => Boards.OfAsync(quiz.Run.Id))));

        _reads.Count.ShouldBe(1);
        all.ShouldAllBe(standings => ReferenceEquals(standings, all[0]));
        all[0].Select(s => (s.Player, s.Place)).ShouldBe([(ploy.Id, 1), (noor.Id, 2)]);
    }

    // Thirty guests with no name on a board each add a player: one load is out and one waits, however many versions are asked.
    [Test]
    public async Task Of_WhenItChangesWhileALoadIsOut_ShouldLoadOnceMoreForEveryoneWhoWaits()
    {
        var (quiz, _, _) = await PlayedAsync();
        _reads.Reset();
        _reads.Hold();
        var asked = new List<Task<IReadOnlyList<QuizStanding>>> { Boards.OfAsync(quiz.Run.Id) };
        await _reads.Held;
        for (var index = 0; index < 10; index++)
        {
            await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, $"late-{index}", $"Late {index}");
            asked.Add(Boards.OfAsync(quiz.Run.Id));
        }
        await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "latest", "Latest");

        _reads.Release();
        var all = await Task.WhenAll(asked);

        _reads.Count.ShouldBe(2);
        all.Skip(1).ShouldAllBe(standings => standings.Count >= 12);
    }

    // SQLite reads on the thread that asks: the load is put on another, so that who asks can wait without holding one.
    [Test]
    public async Task Of_WhenTheReadBlocksItsThread_ShouldNotBlockWhoeverAsks()
    {
        var (quiz, _, _) = await PlayedAsync();
        using var blocked = new ManualResetEventSlim();
        _reads.BlockOn(blocked);

        var asking = Task.Factory.StartNew(() => Boards.OfAsync(quiz.Run.Id), CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        var first = await Task.WhenAny(asking, Task.Delay(CallCounter.DefaultLimit));
        blocked.Set();

        first.ShouldBe(asking);
        (await await asking).Count.ShouldBe(2);
    }

    [Test]
    public async Task Of_WhenTheRevisionMoves_ShouldReadAgain()
    {
        var (quiz, ploy, noor) = await PlayedAsync();
        var round = await RoundAsync(quiz);
        _reads.Reset();
        (await Boards.OfAsync(quiz.Run.Id))[0].Player.ShouldBe(ploy.Id);

        // A corrected answer: the other option is the right one. Nothing is read again until the Revision says so.
        await quiz.CorrectAsync(round, 2);
        (await Boards.OfAsync(quiz.Run.Id))[0].Player.ShouldBe(ploy.Id);
        await RaiseAsync(quiz.Run.Id);
        var corrected = await Boards.OfAsync(quiz.Run.Id);

        corrected[0].Player.ShouldBe(noor.Id);
        corrected[0].Points.ShouldBePositive();
        _reads.Count.ShouldBe(2);
    }

    [Test]
    public async Task Of_WhenSomeoneJoins_ShouldReadAgainAndPlaceThemAtNothing()
    {
        var (quiz, _, _) = await PlayedAsync();
        (await Boards.OfAsync(quiz.Run.Id)).Count.ShouldBe(2);

        var aiko = await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "guest-aiko", "Aiko");
        var standings = await Boards.OfAsync(quiz.Run.Id);

        standings.Count.ShouldBe(3);
        var theirs = standings.Single(s => s.Player == aiko.Id);
        theirs.Points.ShouldBe(0);
        theirs.Place.ShouldBe(2);
    }

    [Test]
    public async Task Of_WhenItFails_ShouldTryAgain()
    {
        var (quiz, ploy, _) = await PlayedAsync();
        _reads.FailNext();

        var asked = Boards.OfAsync(quiz.Run.Id);
        await asked.ContinueWith(_ => { }, TaskScheduler.Default);
        asked.IsFaulted.ShouldBeTrue();
        var again = await Boards.OfAsync(quiz.Run.Id);

        again[0].Player.ShouldBe(ploy.Id);
    }

    // A stored pick is 0-based and the round's correct option 1-based.
    [TestCase(1, 0)]
    [TestCase(3, 2)]
    public async Task Of_WhenTheRightOptionIsTheFirstOrTheLast_ShouldCountIt(int correct, int pick)
    {
        var quiz = await QuizAsync();
        var ploy = await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "guest-ploy", "Ploy");
        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        await quiz.Seed.AnswerAsync(round.Id, ploy.GuestId, pick, 2000);
        await quiz.Seed.CloseAsync(round.Id);
        await quiz.CorrectAsync(round.Id, correct);

        var standings = await Boards.OfAsync(quiz.Run.Id);

        standings.Single().Right.ShouldBe(1);
        standings.Single().Points.ShouldBe(900);
    }

    [Test]
    public async Task Of_WhenTheQuizRunsAgain_ShouldDropTheRunBefore()
    {
        var (quiz, _, _) = await PlayedAsync();
        await Boards.OfAsync(quiz.Run.Id);
        _reads.Reset();
        await Boards.OfAsync(quiz.Run.Id);
        _reads.Count.ShouldBe(0);
        var next = await quiz.Seed.RunAsync(quiz.Deck.SlideId, quiz.Deck.SessionId, number: 2);

        (await Boards.OfAsync(next.Id)).ShouldAllBe(s => s.Points == 0);
        _reads.Reset();
        await Boards.OfAsync(quiz.Run.Id);

        _reads.Count.ShouldBe(1);
    }

    [Test]
    public async Task Of_WhenMoreRunsAreReadThanAreKept_ShouldDropTheOneReadLongestAgo()
    {
        var quiz = await QuizAsync();
        var runs = new List<QuizRun> { quiz.Run };
        for (var number = 2; number <= QuizBoards.KEPT_RUNS + 1; number++)
        {
            runs.Add(await quiz.Seed.RunAsync(quiz.Deck.SlideId, quiz.Deck.SessionId, number));
        }
        // Newest first, so that no run drops the ones before it.
        foreach (var run in Enumerable.Reverse(runs))
        {
            await Boards.OfAsync(run.Id);
        }
        _reads.Reset();

        await Boards.OfAsync(runs[0].Id);
        _reads.Count.ShouldBe(0);
        await Boards.OfAsync(runs[^1].Id);

        _reads.Count.ShouldBe(1);
    }

    [Test]
    public async Task Of_WhenThereIsNoSuchRun_ShouldBeEmpty()
    {
        var standings = await Boards.OfAsync(Guid.NewGuid());

        standings.ShouldBeEmpty();
    }

    private async Task<LiveQuiz> QuizAsync() => await LiveQuiz.CreateAsync(Factory.Services, await SeedPollAsync());

    // Question 1 played and closed: Ploy picked the right option, Noor the second.
    private async Task<(LiveQuiz Quiz, QuizPlayer Ploy, QuizPlayer Noor)> PlayedAsync()
    {
        var quiz = await QuizAsync();
        var ploy = await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "guest-ploy", "Ploy");
        var noor = await quiz.Seed.PlayerAsync(quiz.Deck.SessionId, "guest-noor", "Noor");
        var round = await quiz.Seed.OpenAsync(quiz.Run, 1);
        await quiz.Seed.AnswerAsync(round.Id, ploy.GuestId, 0, 2000);
        await quiz.Seed.AnswerAsync(round.Id, noor.GuestId, 1, 1000);
        await quiz.Seed.CloseAsync(round.Id);
        return (quiz, ploy, noor);
    }

    private async Task<Guid> RoundAsync(LiveQuiz quiz)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.Where(r => r.QuizRunId == quiz.Run.Id).Select(r => r.Id).SingleAsync();
    }

    private async Task RaiseAsync(Guid runId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.QuizRuns.Where(r => r.Id == runId).ExecuteUpdateAsync(s => s.SetProperty(r => r.Revision, r => r.Revision + 1));
    }

    // Counts the reads of answers, and fails one when told to.
    private sealed class AnswerReads : DbCommandInterceptor
    {
        private int _count;
        private int _fail;
        private ManualResetEventSlim? _block;
        private TaskCompletionSource? _release;
        private readonly TaskCompletionSource _held = new(TaskCreationOptions.RunContinuationsAsynchronously);

        // Completes when a read is being held.
        public Task Held => _held.Task;

        // Holds the next reads until Release.
        public void Hold() => _release = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public void Release() => _release?.SetResult();

        // Keeps the next read's thread until the event is set.
        public void BlockOn(ManualResetEventSlim block) => _block = block;

        public int Count => Volatile.Read(ref _count);

        public void Reset() => Interlocked.Exchange(ref _count, 0);

        public void FailNext() => Interlocked.Exchange(ref _fail, 1);

        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (command.CommandText.Contains("\"PollAnswers\"", StringComparison.Ordinal) && command.CommandText.StartsWith("SELECT", StringComparison.Ordinal))
            {
                if (Interlocked.Exchange(ref _fail, 0) == 1)
                {
                    throw new TimeoutException("The read failed.");
                }
                Interlocked.Increment(ref _count);
                Interlocked.Exchange(ref _block, null)?.Wait(cancellationToken);
                if (_release is { } release)
                {
                    _held.TrySetResult();
                    await release.Task;
                }
            }
            return result;
        }
    }
}
