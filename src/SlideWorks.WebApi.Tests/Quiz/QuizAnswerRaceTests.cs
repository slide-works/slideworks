using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// Quiz answers against each other, a second server and the round's changes. A second server is a second AnswerWriter over
// the same database. To put a change between an answer's arrival and its commit, the test holds the round's lock in a
// transaction of its own, queues the answer, makes the change and commits: the writer reads the round after it.
[TestFixture]
[CancelAfter(120000)]
public class QuizAnswerRaceTests : PollTestFixture
{
    private const int ROOM = 1000;

    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(60);

    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _second = new();
    private readonly WriteHold _answerInsert = new(WriteHold.Writes("INSERT", "PollAnswers"), WriteHold.Reads("PollAnswers"));

    private QuizRowSeed Quiz => new(Factory.Services);

    private FakePollTallies Tallies => Factory.Services.GetRequiredService<FakePollTallies>();

    private AnswerWriter Writer => Factory.Services.GetRequiredService<AnswerWriter>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollTallies.AddTo(services);
        foreach (var source in services.Where(d => d.ServiceType == typeof(IRoundDeadlineSource)).ToList())
        {
            services.Remove(source);
        }
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second, _answerInsert));
    }

    [SetUp]
    public void NewMinute() => Clock.Advance(TimeSpan.FromMinutes(2));

    [Test]
    public async Task Answer_WhenTwoTabsTapAtOnce_ShouldStoreOne()
    {
        var (poll, round, target) = await OpenQuestionAsync();
        var guest = GuestCookie.NewId();
        using var other = new AnswerWriter(Factory.Services.GetRequiredService<IServiceScopeFactory>(), Tallies, Clock, NullLogger<AnswerWriter>.Instance);
        _locks.Watch($"poll:{poll.DeckId}");
        _second.Reset();
        _answerInsert.Arm(TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted);

        var one = Writer.ReplaceAsync(target, guest, [0], 0, arrived: round.OpenedAt!.Value.AddSeconds(1));
        await BoundedAsync(_answerInsert.Engaged);
        var two = other.ReplaceAsync(target, guest, [2], 0, arrived: round.OpenedAt.Value.AddSeconds(2));
        var results = await BoundedAsync(Task.WhenAll(one, two));
        _answerInsert.Disarm();

        foreach (var result in results)
        {
            var written = result.ShouldBeOfType<RoundWrite.Written>();
            written.Picks.ShouldBe([0]);
            written.ElapsedMs.ShouldBe(1000);
            written.Revision.ShouldBe(1);
        }
        var stored = (await AnswersAsync(round.Id)).Single();
        stored.Picks.ShouldBe([0]);
        stored.ElapsedMs.ShouldBe(1000);
        Tallies.Applied.Count(a => a.Round.RoundId == round.Id.ToString()).ShouldBe(1);
    }

    [Test]
    public async Task Answer_WhenTwoTapsShareAGroup_ShouldKeepTheFirst()
    {
        var (_, round, target) = await OpenQuestionAsync();
        var guest = GuestCookie.NewId();
        var taps = new List<Task<RoundWrite>>();

        await WhileHeldAsync(round.Id, _ =>
        {
            // The first group is another guest's and waits for the lock, so the two taps are queued for the next one together.
            taps.Add(Writer.ReplaceAsync(target, GuestCookie.NewId(), [1], 0, arrived: round.OpenedAt));
            taps.Add(Writer.ReplaceAsync(target, guest, [2], 0, arrived: round.OpenedAt!.Value.AddSeconds(1)));
            taps.Add(Writer.ReplaceAsync(target, guest, [0], 0, arrived: round.OpenedAt.Value.AddSeconds(2)));
            return Task.CompletedTask;
        });
        var results = await BoundedAsync(Task.WhenAll(taps));

        results.Skip(1).Select(r => r.ShouldBeOfType<RoundWrite.Written>()).ShouldAllBe(w => w.Picks.Single() == 2 && w.ElapsedMs == 1000);
        (await AnswersAsync(round.Id)).Count.ShouldBe(2);
        Tallies.Applied.Count(a => a.Round.RoundId == round.Id.ToString()).ShouldBe(2);
    }

    [Test]
    public async Task Answer_WhenTheQuestionClosesFirst_ShouldWriteNothingNewAndStillReturnTheStoredOne()
    {
        var (_, round, target) = await OpenQuestionAsync();
        var guest = GuestCookie.NewId();
        var newcomer = GuestCookie.NewId();
        await BoundedAsync(Writer.ReplaceAsync(target, guest, [1], 0, arrived: round.OpenedAt));
        var sends = new List<Task<RoundWrite>>();

        await WhileHeldAsync(round.Id, async db =>
        {
            sends.Add(Writer.ReplaceAsync(target, guest, [2], 0, arrived: round.OpenedAt));
            sends.Add(Writer.ReplaceAsync(target, newcomer, [2], 0, arrived: round.OpenedAt));
            Clock.Advance(TimeSpan.FromSeconds(1));
            var now = Clock.GetUtcNow();
            await db.PollRounds.Where(r => r.Id == round.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.ClosedAt, now));
        });
        var results = await BoundedAsync(Task.WhenAll(sends));

        results[0].ShouldBeOfType<RoundWrite.Written>().Picks.ShouldBe([1]);
        // It arrived while the question was open, so its phone is told it came too late, not that it sent nothing.
        results[1].ShouldBeOfType<RoundWrite.Late>();
        (await AnswersAsync(round.Id)).Select(a => a.GuestId).ShouldBe([guest]);
    }

    // Ten more seconds commit between the answer's arrival, after the old end, and its commit.
    [Test]
    public async Task Answer_WhenTimeIsAddedFirst_ShouldCountWithinTheNewLimit()
    {
        var (_, round, target) = await OpenQuestionAsync();
        var arrived = round.ClosesAt!.Value.AddSeconds(5);
        var sends = new List<Task<RoundWrite>>();

        await WhileHeldAsync(round.Id, async db =>
        {
            sends.Add(Writer.ReplaceAsync(target, GuestCookie.NewId(), [0], 0, arrived: arrived));
            var end = round.ClosesAt.Value.AddSeconds(10);
            var limit = round.LimitMs + 10000;
            await db.PollRounds.Where(r => r.Id == round.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.ClosesAt, end).SetProperty(r => r.LimitMs, limit));
        });
        var result = (await BoundedAsync(Task.WhenAll(sends))).Single();

        result.ShouldBeOfType<RoundWrite.Written>().ElapsedMs.ShouldBe(25000);
    }

    // A room of 1,000 named guests answers at once, through the answers' own checks.
    [Test]
    public async Task Answers_WhenAThousandArriveAtOnce_ShouldAllBeStored()
    {
        var (poll, round, _) = await OpenQuestionAsync();
        var guests = Enumerable.Range(0, ROOM).Select(_ => GuestCookie.NewId()).ToList();
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.AudienceJoins.AddRange(guests.Select(guest => new SlideWorks.WebApi.Features.Live.AudienceJoin { SessionId = poll.SessionId, GuestId = guest, JoinedAt = Clock.GetUtcNow() }));
            db.QuizPlayers.AddRange(guests.Select((guest, i) => new QuizPlayer { Id = Guid.NewGuid(), SessionId = poll.SessionId, GuestId = guest, Name = $"Ploy {i}", NameKey = $"ploy {i}", CreatedAt = Clock.GetUtcNow() }));
            await db.SaveChangesAsync();
        }
        var arrived = Clock.GetUtcNow();

        var watch = Stopwatch.StartNew();
        var results = await BoundedAsync(Task.WhenAll(guests.Select(async guest =>
        {
            await using var scope = Factory.Services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<IPollAnswers>().SubmitAsync(poll.Code, guest, new AnswerRequest(round.Id.ToString(), [0], 0), null, arrived);
        })));
        await TestContext.Out.WriteLineAsync($"{ROOM} quiz answers in {watch.ElapsedMilliseconds} ms");

        results.OfType<AnswerResult.Accepted>().Count().ShouldBe(ROOM);
        (await AnswersAsync(round.Id)).Count.ShouldBe(ROOM);
    }

    private async Task<(SeededPoll Poll, PollRound Round, PollRoundRef Target)> OpenQuestionAsync()
    {
        var poll = await SeedPollAsync();
        await Quiz.QuizAsync(poll.SlideId);
        var round = await Quiz.OpenAsync(await Quiz.RunAsync(poll.SlideId, poll.SessionId), 1);
        return (poll, round, new PollRoundRef(poll.DeckId, PollKind.Quiz, poll.Slide, poll.SlideId, poll.SessionId.ToString(), round.Id.ToString(), 3));
    }

    // Holds the round's lock, runs the change in that transaction and commits it.
    private async Task WhileHeldAsync(Guid roundId, Func<AppDbContext, Task> change)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(Features.Polls.Polls.RoundLock(roundId));
        await change(db);
        await transaction.CommitAsync();
    }

    // The task's result, failing the test when it doesn't come within WAIT rather than hanging it.
    private static async Task<T> BoundedAsync<T>(Task<T> task)
    {
        await BoundedAsync((Task)task);
        return await task;
    }

    private static async Task BoundedAsync(Task task)
    {
        var first = await Task.WhenAny(task, Task.Delay(WAIT, CancellationToken.None));
        first.ShouldBeSameAs(task, $"not done within {WAIT}");
        await task;
    }

    private async Task<List<PollAnswer>> AnswersAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollAnswers.AsNoTracking().Where(a => a.RoundId == roundId).ToListAsync();
    }
}
