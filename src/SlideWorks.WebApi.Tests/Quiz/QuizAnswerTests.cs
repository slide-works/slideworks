using System.Collections.Concurrent;
using System.Data.Common;
using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// A quiz answer on PUT /api/join/{code}/poll/answer (C8): the first one counts, with the time it arrived. The quiz is
// QuizRowSeed's (20 seconds, question 1 has three options), its rounds are written by the seed and the clock is the test's.
// Names are a fake's, the tally is a fake's (so nothing publishes) and the deadlines are taken out.
[TestFixture]
[CancelAfter(60000)]
public class QuizAnswerTests : PollTestFixture
{
    private const int LIMIT_MS = 20000;

    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(30);

    private readonly SqlLog _sql = new();

    private QuizRowSeed Quiz => new(Factory.Services);

    private FakeQuizPlayers Players => Factory.Services.GetRequiredService<FakeQuizPlayers>();

    private FakePollTallies Tallies => Factory.Services.GetRequiredService<FakePollTallies>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizPlayers.AddTo(services);
        FakePollTallies.AddTo(services);
        foreach (var source in services.Where(d => d.ServiceType == typeof(IRoundDeadlineSource)).ToList())
        {
            services.Remove(source);
        }
        services.ConfigureAppDbContext(options => options.AddInterceptors(_sql));
    }

    [SetUp]
    public void NewMinute() => Clock.Advance(TimeSpan.FromMinutes(2));

    [Test]
    public async Task Answer_WhenSentTwice_ShouldKeepTheFirst()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        await using var guest = await JoinAsync(poll);
        Clock.Advance(TimeSpan.FromSeconds(2));

        var first = await AnswerAsync(guest, poll, round.Id, [0]);
        Clock.Advance(TimeSpan.FromSeconds(3));
        var second = await AnswerAsync(guest, poll, round.Id, [2]);
        var stored = await AnswersAsync(round.Id);

        first.Status.ShouldBe(HttpStatusCode.OK);
        // The pick, the revision and the time, and nothing that says right or wrong.
        first.Body.EnumerateObject().Select(p => p.Name).ShouldBe(["picks", "revision", "elapsedMs"], ignoreOrder: true);
        first.Body.GetProperty("elapsedMs").GetInt32().ShouldBe(2000);
        second.Status.ShouldBe(HttpStatusCode.OK);
        second.Body.GetRawText().ShouldBe(first.Body.GetRawText());
        stored.Count.ShouldBe(1);
        stored[0].Picks.ShouldBe([0]);
        stored[0].ElapsedMs.ShouldBe(2000);
        stored[0].Revision.ShouldBe(1);
        var applied = Tallies.Applied.Where(a => a.Round.RoundId == round.Id.ToString()).ToList();
        applied.Count.ShouldBe(1);
        applied[0].Round.ShouldBe(new PollRoundRef(poll.DeckId, PollKind.Quiz, poll.Slide, poll.SlideId, poll.SessionId.ToString(), round.Id.ToString(), 3));
    }

    [Test]
    public async Task Answer_WhenRetried_ShouldReturnTheStoredOne()
    {
        var (poll, run, round) = await OpenQuestionAsync();
        await using var guest = await JoinAsync(poll);
        Clock.Advance(TimeSpan.FromSeconds(2));
        var first = await AnswerAsync(guest, poll, round.Id, [1]);

        Clock.Advance(TimeSpan.FromSeconds(30));
        var afterTheEnd = await AnswerAsync(guest, poll, round.Id, [1]);
        await Quiz.CloseAsync(round.Id);
        var closed = await AnswerAsync(guest, poll, round.Id, [1]);
        // The question is run again: the old round still answers a repeat, and takes nothing from anyone else.
        var replay = await Quiz.OpenAsync(run, 1);
        var replayed = await AnswerAsync(guest, poll, round.Id, [0]);
        await using var other = await JoinAsync(poll);
        var tooOld = await AnswerAsync(other, poll, round.Id, [0]);

        first.Status.ShouldBe(HttpStatusCode.OK);
        foreach (var repeat in new[] { afterTheEnd, closed, replayed })
        {
            repeat.Status.ShouldBe(HttpStatusCode.OK);
            repeat.Body.GetRawText().ShouldBe(first.Body.GetRawText());
        }
        tooOld.Status.ShouldBe(HttpStatusCode.Conflict);
        tooOld.Body.GetProperty("error").GetString().ShouldBe("stale");
        (await AnswersAsync(round.Id)).Count.ShouldBe(1);
        (await AnswersAsync(replay.Id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Answer_WhenLate_ShouldBeStale()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        await using var onTime = await JoinAsync(poll);
        await using var late = await JoinAsync(poll);
        await using var afterClose = await JoinAsync(poll);

        Clock.Advance(TimeSpan.FromMilliseconds(LIMIT_MS));
        var last = await AnswerAsync(onTime, poll, round.Id, [0]);
        Clock.Advance(TimeSpan.FromMilliseconds(1));
        var tooLate = await AnswerAsync(late, poll, round.Id, [0]);
        await Quiz.CloseAsync(round.Id);
        var closed = await AnswerAsync(afterClose, poll, round.Id, [0]);

        last.Status.ShouldBe(HttpStatusCode.OK);
        last.Body.GetProperty("elapsedMs").GetInt32().ShouldBe(LIMIT_MS);
        foreach (var refused in new[] { tooLate, closed })
        {
            refused.Status.ShouldBe(HttpStatusCode.Conflict);
            refused.Body.GetProperty("error").GetString().ShouldBe("stale");
            refused.Body.GetProperty("late").GetBoolean().ShouldBeTrue();
        }
        (await AnswersAsync(round.Id)).Select(a => a.GuestId).ShouldBe([onTime.GuestId]);
    }

    [Test]
    public async Task Answer_WhenTheRoundIsNotOpenYet_ShouldBeStale()
    {
        var (poll, run) = await SeedQuizAsync();
        var round = await Quiz.ScheduledAsync(run, 1, Clock.GetUtcNow().AddSeconds(3));
        await using var guest = await JoinAsync(poll);

        var response = await AnswerAsync(guest, poll, round.Id, [0]);

        response.Status.ShouldBe(HttpStatusCode.Conflict);
        response.Body.TryGetProperty("late", out _).ShouldBeFalse();
        (await AnswersAsync(round.Id)).ShouldBeEmpty();
    }

    // The writer itself, since no route can send an answer that arrived before the round it names was opened.
    [Test]
    public async Task Answer_WhenItArrivedBeforeTheOpening_ShouldBeStale()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        var writer = Factory.Services.GetRequiredService<IRoundAnswerWriter>();
        var target = new PollRoundRef(poll.DeckId, PollKind.Quiz, poll.Slide, poll.SlideId, poll.SessionId.ToString(), round.Id.ToString(), 3);

        var before = await writer.ReplaceAsync(target, GuestCookie.NewId(), [0], 0, arrived: round.OpenedAt!.Value.AddMilliseconds(-1));
        var at = await writer.ReplaceAsync(target, GuestCookie.NewId(), [0], 0, arrived: round.OpenedAt);

        before.ShouldBeOfType<RoundWrite.Stale>();
        at.ShouldBeOfType<RoundWrite.Written>().ElapsedMs.ShouldBe(0);
        (await AnswersAsync(round.Id)).Count.ShouldBe(1);
        Should.Throw<ArgumentNullException>(() => { _ = writer.ReplaceAsync(target, GuestCookie.NewId(), [0], 0); });
    }

    [Test]
    public async Task Answer_ShouldStoreTheTimeItArrived()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        await using var guest = await JoinAsync(poll);
        Clock.Advance(TimeSpan.FromMilliseconds(1234));

        // The writer can't begin while the round's lock is held, so the answer waits in its queue while the clock goes on.
        Task<Reply> answer;
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await using var hold = await db.Database.BeginTransactionAsync();
            await db.LockAsync(Features.Polls.Polls.RoundLock(round.Id));
            var queued = _sql.NextInsertOrBegin();
            answer = AnswerAsync(guest, poll, round.Id, [1]);
            await BoundedAsync(queued);
            Clock.Advance(TimeSpan.FromSeconds(9));
            await hold.RollbackAsync();
        }
        var response = await answer;

        response.Status.ShouldBe(HttpStatusCode.OK);
        response.Body.GetProperty("elapsedMs").GetInt32().ShouldBe(1234);
        (await AnswersAsync(round.Id)).Single().ElapsedMs.ShouldBe(1234);
    }

    [Test]
    public async Task Answer_WhenTwoPicks_ShouldBeRefused()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        await using var guest = await JoinAsync(poll);

        var two = await AnswerAsync(guest, poll, round.Id, [0, 1]);
        var none = await AnswerAsync(guest, poll, round.Id, []);
        var fifth = await AnswerAsync(guest, poll, round.Id, [4]);
        var negative = await AnswerAsync(guest, poll, round.Id, [-1]);
        var values = await BodyAsync(await guest.AnswerAsync(poll.Code, new { round = round.Id.ToString(), values = new[] { 1 }, revision = 0 }));

        two.Status.ShouldBe(HttpStatusCode.BadRequest);
        two.Body.GetProperty("error").GetString().ShouldBe("picks: pick exactly one");
        none.Body.GetProperty("error").GetString().ShouldBe("picks: pick exactly one");
        fifth.Body.GetProperty("error").GetString().ShouldBe("picks: unknown option 4");
        negative.Body.GetProperty("error").GetString().ShouldBe("picks: unknown option -1");
        values.Body.GetProperty("error").GetString().ShouldBe("picks: required");
        (await AnswersAsync(round.Id)).ShouldBeEmpty();
        Players.CallsFor(guest.GuestId).ShouldBeEmpty();
    }

    [Test]
    public async Task Answer_WhenTheGuestHasNoName_ShouldGiveOne()
    {
        var (poll, run, _) = await OpenQuestionAsync(question: 2);
        var round = await UnclosedAsync(poll);
        await using var unnamed = await JoinAsync(poll);
        await using var named = await JoinAsync(poll);
        await Quiz.PlayerAsync(poll.SessionId, named.GuestId, "Noor");

        (await AnswerAsync(unnamed, poll, round.Id, [1])).Status.ShouldBe(HttpStatusCode.OK);
        (await AnswerAsync(named, poll, round.Id, [1])).Status.ShouldBe(HttpStatusCode.OK);

        Players.CallsFor(unnamed.GuestId).ShouldBe(["Ensure 2"]);
        Players.CallsFor(named.GuestId).ShouldBeEmpty();
        run.SessionId.ShouldBe(poll.SessionId);
    }

    // Question 2 is true or false, so it has two options; broken slots leave only the most a question can have.
    [Test]
    public async Task Answer_WhenTheQuizNoLongerReads_ShouldStillBeAccepted()
    {
        var (poll, _, round) = await OpenQuestionAsync(question: 2);
        await using var guest = await JoinAsync(poll);
        var third = await AnswerAsync(guest, poll, round.Id, [2]);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Slides.Where(s => s.Id == poll.SlideId).ExecuteUpdateAsync(s => s.SetProperty(x => x.SlotsJson, """{"title":"Quiz"}"""));
            await db.Polls.Where(p => p.SlideId == poll.SlideId).ExecuteUpdateAsync(s => s.SetProperty(p => p.Quiz, "nonsense"));
        }

        var response = await AnswerAsync(guest, poll, round.Id, [1]);

        third.Body.GetProperty("error").GetString().ShouldBe("picks: unknown option 2");
        response.Status.ShouldBe(HttpStatusCode.OK);
        (await AnswersAsync(round.Id)).Single().Picks.ShouldBe([1]);
    }

    [Test]
    public async Task Answer_WhenAPollIsOpenToo_ShouldAnswerTheRoundSent()
    {
        var (poll, _, quizRound) = await OpenQuestionAsync();
        var pollRound = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await using var guest = await JoinAsync(poll);

        var response = await AnswerAsync(guest, poll, quizRound.Id, [1]);

        response.Status.ShouldBe(HttpStatusCode.OK);
        (await AnswersAsync(quizRound.Id)).Count.ShouldBe(1);
        (await AnswersAsync(pollRound.Id)).ShouldBeEmpty();
    }

    // What a room of 1,000 costs: a named guest's quiz answer sends the database no more commands than a poll's answer. The
    // guests are seated by a row and answer at the answers' own seam. The writer's group is the same three commands for both
    // and isn't counted.
    [Test]
    public async Task Answer_WhenTheGuestIsNamed_ShouldReadNoMoreThanAPollsAnswer()
    {
        var pollSeed = await SeedPollAsync();
        var pollRound = await Rows.RoundAsync(pollSeed.SlideId, pollSeed.SessionId);
        var voter = await SeatAsync(pollSeed);
        var (poll, _, round) = await OpenQuestionAsync();
        var player = await SeatAsync(poll);
        await Quiz.PlayerAsync(poll.SessionId, player, "Aiko");

        // Made here, so that its loop doesn't begin inside a counted call and add to it.
        Factory.Services.GetRequiredService<IRoundAnswerWriter>().ShouldNotBeNull();

        var asPoll = await _sql.CountAsync(() => SubmitAsync(pollSeed, voter, pollRound.Id));
        var asQuiz = await _sql.CountAsync(() => SubmitAsync(poll, player, round.Id));

        asPoll.Result.ShouldBeOfType<AnswerResult.Accepted>();
        asQuiz.Result.ShouldBeOfType<AnswerResult.Accepted>();
        await TestContext.Out.WriteLineAsync($"commands: poll {asPoll.Commands.Count}, quiz {asQuiz.Commands.Count}\n-- poll\n{string.Join("\n", asPoll.Commands)}\n-- quiz\n{string.Join("\n", asQuiz.Commands)}");
        asPoll.Commands.ShouldContain(sql => sql.Contains("\"PollAnswers\"", StringComparison.Ordinal));
        asQuiz.Commands.Count.ShouldBeLessThanOrEqualTo(asPoll.Commands.Count);
    }

    private async Task<string> SeatAsync(SeededPoll poll)
    {
        var guest = GuestCookie.NewId();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.Add(new AudienceJoin { SessionId = poll.SessionId, GuestId = guest, JoinedAt = Clock.GetUtcNow() });
        await db.SaveChangesAsync();
        return guest;
    }

    private async Task<AnswerResult> SubmitAsync(SeededPoll poll, string guest, Guid round)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPollAnswers>()
            .SubmitAsync(poll.Code, guest, new AnswerRequest(round.ToString(), [1], 0), null, Clock.GetUtcNow());
    }

    // A live deck whose poll slide was made a quiz, with a run.
    private async Task<(SeededPoll Poll, QuizRun Run)> SeedQuizAsync()
    {
        var poll = await SeedPollAsync();
        await Quiz.QuizAsync(poll.SlideId);
        return (poll, await Quiz.RunAsync(poll.SlideId, poll.SessionId));
    }

    private async Task<(SeededPoll Poll, QuizRun Run, PollRound Round)> OpenQuestionAsync(int question = 1)
    {
        var (poll, run) = await SeedQuizAsync();
        return (poll, run, await Quiz.OpenAsync(run, question));
    }

    private async Task<PollRound> UnclosedAsync(SeededPoll poll)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<QuizRoundRows>().UnclosedAsync(poll.SessionId))!;
    }

    private async Task<List<PollAnswer>> AnswersAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollAnswers.AsNoTracking().Where(a => a.RoundId == roundId).ToListAsync();
    }

    private async Task<GuestClient> JoinAsync(SeededPoll poll)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", poll.Code);
        return guest;
    }

    private static async Task<Reply> AnswerAsync(GuestClient guest, SeededPoll poll, Guid round, int[] picks)
        => await BoundedAsync(BodyAsync(await guest.AnswerAsync(poll.Code, new AnswerRequest(round.ToString(), picks, 0))));

    private static async Task<Reply> BodyAsync(HttpResponseMessage response)
    {
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return new Reply(response.StatusCode, document.RootElement.Clone());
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

    private sealed record Reply(HttpStatusCode Status, JsonElement Body);

    // The commands of one call, and a signal for the next transaction it begins.
    private sealed class SqlLog : DbCommandInterceptor, IDbTransactionInterceptor
    {
        // Set in the flow of one call: what the app reads beside it, and the writer's own loop, are left out.
        private readonly AsyncLocal<ConcurrentQueue<string>?> _commands = new();
        private TaskCompletionSource? _begin;

        public async Task<(T Result, IReadOnlyList<string> Commands)> CountAsync<T>(Func<Task<T>> act)
        {
            var commands = new ConcurrentQueue<string>();
            _commands.Value = commands;
            var result = await act();
            _commands.Value = null;
            return (result, [.. commands]);
        }

        public Task NextInsertOrBegin()
        {
            var next = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            Volatile.Write(ref _begin, next);
            return next.Task;
        }

        public ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
        {
            Interlocked.Exchange(ref _begin, null)?.TrySetResult();
            return ValueTask.FromResult(result);
        }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            _commands.Value?.Enqueue(command.CommandText);
            return ValueTask.FromResult(result);
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            _commands.Value?.Enqueue(command.CommandText);
            return ValueTask.FromResult(result);
        }
    }
}
