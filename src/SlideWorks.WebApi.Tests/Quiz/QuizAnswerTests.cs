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
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Quiz;

// A quiz answer on PUT /api/join/{code}/poll/answer (C8): the first one counts, with the time it arrived. The quiz is
// QuizRowSeed's (20 seconds, question 1 has three options), its rounds are written by the seed and the clock is the test's.
// Names are the real ones, behind a gate a test can
// hold or break for one guest. The tally is a fake's (so nothing publishes) and the deadlines are taken out.
[TestFixture]
[CancelAfter(60000)]
public class QuizAnswerTests : PollTestFixture
{
    private const int LIMIT_MS = 20000;

    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(30);

    private readonly SqlLog _sql = new();

    // What happens before a guest is named, for the guests a test sets it for.
    private readonly ConcurrentDictionary<string, Func<Task>> _naming = new();

    // The waits a close has begun for received answers: the limit it gave, and the wait itself.
    private readonly ConcurrentQueue<(TimeSpan Limit, Task Waiting)> _waits = new();
    private TaskCompletionSource _waited = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private QuizRowSeed Quiz => new(Factory.Services);

    private FakePollTallies Tallies => Factory.Services.GetRequiredService<FakePollTallies>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollTallies.AddTo(services);
        services.Remove(services.Single(d => d.ServiceType == typeof(IQuizPlayers)));
        services.AddScoped<IQuizPlayers>(provider => new HookedPlayers(ActivatorUtilities.CreateInstance<QuizPlayers>(provider), _naming));
        foreach (var source in services.Where(d => d.ServiceType == typeof(IRoundDeadlineSource)).ToList())
        {
            services.Remove(source);
        }
        services.ConfigureAppDbContext(options => options.AddInterceptors(_sql));
        services.Remove(services.Single(d => d.ServiceType == typeof(IReceivedAnswers)));
        services.AddSingleton<IReceivedAnswers>(provider => new WatchedAnswers(provider.GetRequiredService<AnswerWriter>(), (limit, waiting) =>
        {
            _waits.Enqueue((limit, waiting));
            _waited.TrySetResult();
        }));
    }

    [SetUp]
    public void NewMinute()
    {
        Clock.Advance(TimeSpan.FromMinutes(2));
        _waits.Clear();
        _waited = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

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

    // The writer itself: by a route it takes a round that opens between the answer's arrival and the checks.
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

    // Sent in time and still being handled when the clock closes the question: the close waits for it.
    [TestCase(false, 2000)]
    [TestCase(true, 500)]
    public async Task Answer_WhenTheCloseComesFirst_ShouldStillBeCounted(bool byHand, int limitMs)
    {
        var (poll, run, round) = await OpenQuestionAsync();
        var guest = await SeatAsync(poll);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var held = _sql.Hold("\"QuizPlayers\"", release.Task);
        var answer = SubmitAsync(poll, guest, round.Id);
        await BoundedAsync(held);
        Clock.Advance(byHand ? TimeSpan.FromSeconds(5) : TimeSpan.FromMilliseconds(LIMIT_MS + 500));

        var close = CloseAsync(poll, run, round.Id, byHand);
        await BoundedAsync(_waited.Task);
        var (limit, waiting) = _waits.Single();
        var waitedForIt = !waiting.IsCompleted;
        release.SetResult();
        var result = await BoundedAsync(answer);
        await BoundedAsync(close);

        limit.ShouldBe(TimeSpan.FromMilliseconds(limitMs));
        waitedForIt.ShouldBeTrue();
        result.ShouldBeOfType<AnswerResult.Accepted>();
        (await FinalOfAsync(round.Id)).Answered.ShouldBe(1);
    }

    // A close doesn't wait for ever, and an answer it left behind hears that it came too late, not that it wasn't sent.
    [TestCase(false, 2000)]
    [TestCase(true, 500)]
    public async Task Answer_WhenTheCloseGivesUp_ShouldSayItWasLate(bool byHand, int limitMs)
    {
        var (poll, run, round) = await OpenQuestionAsync();
        var guest = await SeatAsync(poll);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var held = _sql.Hold("\"QuizPlayers\"", release.Task);
        var answer = SubmitAsync(poll, guest, round.Id);
        await BoundedAsync(held);
        Clock.Advance(byHand ? TimeSpan.FromSeconds(5) : TimeSpan.FromMilliseconds(LIMIT_MS + 500));

        var close = CloseAsync(poll, run, round.Id, byHand);
        await BoundedAsync(_waited.Task);
        Clock.Advance(TimeSpan.FromMilliseconds(limitMs));
        await BoundedAsync(close);
        release.SetResult();
        var result = await BoundedAsync(answer);

        result.ShouldBeOfType<AnswerResult.Stale>().Late.ShouldBeTrue();
        (await FinalOfAsync(round.Id)).Answered.ShouldBe(0);
    }

    // The route's checks are given a body that takes 4 seconds to be read, or one that takes until after the end.
    [Test]
    public async Task Answer_WhenTheBodyComesLate_ShouldBeTimedFromTheBody()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        var slow = await SeatAsync(poll);
        var tooSlow = await SeatAsync(poll);

        var accepted = await SubmitBodyAsync(poll, slow, round.Id, TimeSpan.FromSeconds(4));
        var refused = await SubmitBodyAsync(poll, tooSlow, round.Id, TimeSpan.FromMilliseconds(LIMIT_MS));

        accepted.ShouldBeOfType<AnswerResult.Accepted>().ElapsedMs.ShouldBe(4000);
        refused.ShouldBeOfType<AnswerResult.Stale>().Late.ShouldBeTrue();
        (await AnswersAsync(round.Id)).Single().ElapsedMs.ShouldBe(4000);
    }

    // A poll's answer keeps the time its request came in (C1), however long its body takes.
    [Test]
    public async Task Answer_WhenAPollsBodyComesLate_ShouldStillCount()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var end = Clock.GetUtcNow().AddSeconds(10);
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.Where(r => r.Id == round.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.ClosesAt, end));
        }

        var result = await SubmitBodyAsync(poll, await SeatAsync(poll), round.Id, TimeSpan.FromSeconds(30));

        result.ShouldBeOfType<AnswerResult.Accepted>();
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
        (await PlayersAsync(poll)).ShouldBeEmpty();
    }

    [Test]
    public async Task Answer_WhenTheGuestHasNoName_ShouldGiveOne()
    {
        var (poll, _, round) = await OpenQuestionAsync(question: 2);
        await using var unnamed = await JoinAsync(poll);
        await using var named = await JoinAsync(poll);
        await Quiz.PlayerAsync(poll.SessionId, named.GuestId, "Noor");

        (await AnswerAsync(unnamed, poll, round.Id, [1])).Status.ShouldBe(HttpStatusCode.OK);
        (await AnswerAsync(named, poll, round.Id, [1])).Status.ShouldBe(HttpStatusCode.OK);

        var players = await PlayersAsync(poll);
        players.Count.ShouldBe(2);
        var given = players.Single(p => p.GuestId == unnamed.GuestId);
        given.Assigned.ShouldBeTrue();
        given.FromQuestion.ShouldBe(2);
        players.Single(p => p.GuestId == named.GuestId).Name.ShouldBe("Noor");
    }

    // A room's names can take longer to make than a question lasts.
    [Test]
    public async Task Answer_WhenTheNameTakesLongerThanTheRound_ShouldStillStand()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        await using var guest = await JoinAsync(poll);
        var naming = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        _naming[guest.GuestId] = () =>
        {
            naming.TrySetResult();
            return release.Task;
        };
        Clock.Advance(TimeSpan.FromSeconds(19));

        var answer = AnswerAsync(guest, poll, round.Id, [0]);
        await BoundedAsync(naming.Task);
        var stored = await AnswersAsync(round.Id);
        Clock.Advance(TimeSpan.FromSeconds(30));
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            (await scope.ServiceProvider.GetRequiredService<IQuizRounds>().CloseDueAsync(round.Id)).ShouldBeTrue();
        }
        release.SetResult();
        var response = await BoundedAsync(answer);

        stored.Single().ElapsedMs.ShouldBe(19000);
        response.Status.ShouldBe(HttpStatusCode.OK);
        response.Body.GetProperty("elapsedMs").GetInt32().ShouldBe(19000);
        (await FinalOfAsync(round.Id)).Answered.ShouldBe(1);
        (await PlayersAsync(poll)).Single().GuestId.ShouldBe(guest.GuestId);
    }

    [Test]
    public async Task Answer_WhenNamingFails_ShouldStillStandAndTheRepeatShouldName()
    {
        var (poll, _, round) = await OpenQuestionAsync();
        await using var guest = await JoinAsync(poll);
        await using var other = await JoinAsync(poll);
        _naming[guest.GuestId] = () => Task.FromException(new InvalidOperationException("The names are unavailable."));
        _naming[other.GuestId] = _naming[guest.GuestId];

        var first = await AnswerAsync(guest, poll, round.Id, [1]);
        var otherFirst = await AnswerAsync(other, poll, round.Id, [1]);
        var unnamed = await PlayersAsync(poll);
        _naming.Clear();
        var whileOpen = await AnswerAsync(guest, poll, round.Id, [1]);
        await Quiz.CloseAsync(round.Id);
        var afterClose = await AnswerAsync(other, poll, round.Id, [1]);
        var players = await PlayersAsync(poll);

        first.Status.ShouldBe(HttpStatusCode.OK);
        otherFirst.Status.ShouldBe(HttpStatusCode.OK);
        unnamed.ShouldBeEmpty();
        whileOpen.Body.GetRawText().ShouldBe(first.Body.GetRawText());
        afterClose.Body.GetRawText().ShouldBe(otherFirst.Body.GetRawText());
        players.Select(p => p.GuestId).ShouldBe([guest.GuestId, other.GuestId], ignoreOrder: true);
        players.ShouldAllBe(p => p.FromQuestion == 1);
        (await AnswersAsync(round.Id)).Count.ShouldBe(2);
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

    private async Task<List<QuizPlayer>> PlayersAsync(SeededPoll poll)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().QuizPlayers.AsNoTracking().Where(p => p.SessionId == poll.SessionId).ToListAsync();
    }

    // The clock's close, or the presenter's.
    private async Task CloseAsync(SeededPoll poll, QuizRun run, Guid roundId, bool byHand)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var rounds = scope.ServiceProvider.GetRequiredService<IQuizRounds>();
        if (byHand)
        {
            await rounds.CloseAsync(poll.DeckId, poll.Slide, new QuizActionRequest(run.Id.ToString(), 1));
        }
        else
        {
            (await rounds.CloseDueAsync(roundId)).ShouldBeTrue();
        }
    }

    // PUT …/poll/answer as the route's own checks see it, with a body that is this long in coming.
    private async Task<AnswerResult> SubmitBodyAsync(SeededPoll poll, string guest, Guid round, TimeSpan delay)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var json = JsonSerializer.SerializeToUtf8Bytes(new { round = round.ToString(), picks = new[] { 1 }, revision = 0 });
        await using var body = new SlowBody(json, () => Clock.Advance(delay));
        return await scope.ServiceProvider.GetRequiredService<GuestPolls>().SubmitAsync(poll.Code, null, guest, body, IPAddress.Loopback);
    }

    private async Task<PollFinal> FinalOfAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking().SingleAsync(r => r.Id == roundId)).Final!;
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

    // The real names, with the test's hook for a guest run before they are named.
    private sealed class HookedPlayers(IQuizPlayers real, ConcurrentDictionary<string, Func<Task>> naming) : IQuizPlayers
    {
        public async Task<QuizPlayer> EnsureAsync(Guid sessionId, string guestId, int? question)
        {
            if (naming.TryGetValue(guestId, out var before))
            {
                await before();
            }
            return await real.EnsureAsync(sessionId, guestId, question);
        }

        public Task<QuizNameResult> SetNameAsync(string deckId, Guid sessionId, string guestId, string? name) => real.SetNameAsync(deckId, sessionId, guestId, name);

        public Task<string> SuggestAsync(Guid sessionId, string guestId) => real.SuggestAsync(sessionId, guestId);

        public Task<QuizPlayerList> ListAsync(string deckId, int slide) => real.ListAsync(deckId, slide);

        public Task<PollControlView> RenameAsync(string deckId, int slide, string player) => real.RenameAsync(deckId, slide, player);
    }

    // A body that takes its time: the clock goes on before the first of it is read.
    private sealed class SlowBody(byte[] content, Action wait) : MemoryStream(content)
    {
        private Action? _wait = wait;

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            Interlocked.Exchange(ref _wait, null)?.Invoke();
            return base.ReadAsync(buffer, cancellationToken);
        }
    }

    // The writer's own notes of received answers, telling the test of each wait a close begins.
    private sealed class WatchedAnswers(IReceivedAnswers real, Action<TimeSpan, Task> waits) : IReceivedAnswers
    {
        public IDisposable Receive(Guid roundId) => real.Receive(roundId);

        public Task WhenStoredAsync(Guid roundId, TimeSpan limit)
        {
            var waiting = real.WhenStoredAsync(roundId, limit);
            waits(limit, waiting);
            return waiting;
        }
    }

    // The commands of one call, and a signal for the next transaction it begins.
    private sealed class SqlLog : DbCommandInterceptor, IDbTransactionInterceptor
    {
        // Set in the flow of one call: what the app reads beside it, and the writer's own loop, are left out.
        private readonly AsyncLocal<ConcurrentQueue<string>?> _commands = new();
        private TaskCompletionSource? _begin;
        private (string Table, TaskCompletionSource Held, Task Release)? _hold;

        // Holds the next read that names the table until release completes; what is returned completes once it is held.
        public Task Hold(string table, Task release)
        {
            var held = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _hold = (table, held, release);
            return held.Task;
        }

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

        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            _commands.Value?.Enqueue(command.CommandText);
            if (_hold is { } hold && command.CommandText.Contains(hold.Table, StringComparison.Ordinal))
            {
                _hold = null;
                hold.Held.SetResult();
                await hold.Release;
            }
            return result;
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            _commands.Value?.Enqueue(command.CommandText);
            return ValueTask.FromResult(result);
        }
    }
}
