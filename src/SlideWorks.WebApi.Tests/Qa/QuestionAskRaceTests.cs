using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Qa;

// An ask racing the round's close, and two asks that pick the same position. The room on screen is FakeAudienceRoom, which
// keeps saying questions are open, so the ask is the one that finds out under its locks whether the round still is. The first
// racer is held inside its write transaction (WriteHold) until the second has asked for the deck's lock (Postgres) or begun a
// transaction (SQLite, where BEGIN IMMEDIATE queues it), so the order is fixed and nothing sleeps. A close that commits
// writes Final from the questions it can see: a question accepted after that is missing from Final for good.
[TestFixture]
[CancelAfter(60000)]
public class QuestionAskRaceTests : QaTestFixture
{
    private const string TEXT = "How do you split a big change?";

    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _second = new();
    private readonly WriteHold _questionInsert = new(WriteHold.Writes("INSERT", "Questions"));
    private readonly WriteHold _roundClose = new(WriteHold.Writes("UPDATE", "PollRounds"));
    private readonly CompetingInsert _competing = new();

    private FakeAudienceRoom Room => Factory.Services.GetRequiredService<FakeAudienceRoom>();

    protected override void ConfigureQaServices(IServiceCollection services)
    {
        FakeAudienceRoom.AddTo(services);
        FakeRoundAnswerWriter.AddTo(services);
        FakeQuestionPublisher.AddTo(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second, _questionInsert, _roundClose, _competing));
    }

    private Task SecondQueued => TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted;

    [Test]
    public async Task Ask_WhenTheCloseStartsAfterTheAskWroteItsQuestion_ShouldPutTheQuestionInFinal()
    {
        var seeded = await ArrangeAsync();
        await using var guest = await JoinAsync(seeded);
        Watch(seeded.DeckId);
        _questionInsert.Arm(SecondQueued);

        var ask = guest.AskAsync(seeded.Code, new AskRequest(TEXT, null));
        await Bounded.AwaitAsync(_questionInsert.Engaged, "the ask's question write", Gate.DefaultLimit);
        var close = CloseAsync(seeded);
        await Bounded.AwaitAsync(Task.WhenAll(ask, close), "the ask and the close", Gate.DefaultLimit);
        _questionInsert.Disarm();
        using var response = await ask;

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var round = await RoundAsync(seeded.RoundId);
        round.ClosedAt.ShouldNotBeNull();
        round.Final.ShouldNotBeNull().Options.ShouldBe([TEXT], "the accepted question is missing from Final");
        (await QuestionCountAsync(seeded.RoundId)).ShouldBe(1);
    }

    [Test]
    public async Task Ask_WhenTheCloseHasWrittenClosedAtButNotCommitted_ShouldBeRefusedAndStoreNothing()
    {
        var seeded = await ArrangeAsync();
        await using var guest = await JoinAsync(seeded);
        Watch(seeded.DeckId);
        _roundClose.Arm(SecondQueued);

        var close = CloseAsync(seeded);
        await Bounded.AwaitAsync(_roundClose.Engaged, "the close's write", Gate.DefaultLimit);
        var ask = guest.AskAsync(seeded.Code, new AskRequest(TEXT, null));
        await Bounded.AwaitAsync(Task.WhenAll(ask, close), "the ask and the close", Gate.DefaultLimit);
        _roundClose.Disarm();
        using var response = await ask;

        // Either the question is in Final or the ask is refused; never accepted and missing.
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldContain(GuestQaErrors.QUESTIONS_OFF);
        (await QuestionCountAsync(seeded.RoundId)).ShouldBe(0);
        (await RoundAsync(seeded.RoundId)).Final.ShouldNotBeNull().Options.ShouldBeEmpty();
    }

    [Test]
    public async Task Ask_WhenAnotherWriterTookThePositionAfterItWasRead_ShouldTakeTheNextOne()
    {
        // The asks of one deck serialise on its lock, so two asks cannot reach the clash; a writer that does not take the lock
        // can (a pod still running the previous version during a rollout). SQLite's write lock makes that writer wait for the
        // ask's commit instead, so the clash cannot arise there.
        if (!TestDb.IsPostgres)
        {
            Assert.Ignore("SQLite: BEGIN IMMEDIATE makes a writer outside the lock wait for the ask's commit, so the position cannot clash.");
        }
        var seeded = await ArrangeAsync();
        await using var guest = await JoinAsync(seeded);
        _competing.Arm(() => QaRowSeed.QuestionAsync(seeded.RoundId, "The other writer's question"));

        using var response = await guest.AskAsync(seeded.Code, new AskRequest(TEXT, null));
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        body.GetProperty("question").GetProperty("number").GetInt32().ShouldBe(2, "the ask took the next position after the clash");
        (await OptionTextsAsync(seeded.RoundId)).ShouldBe(["The other writer's question", TEXT]);
        (await QuestionCountAsync(seeded.RoundId)).ShouldBe(2);
    }

    private void Watch(string deckId)
    {
        _locks.Watch(SlideWorks.WebApi.Features.Polls.Polls.DeckLock(deckId));
        _second.Reset();
    }

    private async Task CloseAsync(SeededQa seeded)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IQaRounds>().CloseAsync(seeded.DeckId, seeded.SessionId);
    }

    private async Task<SeededQa> ArrangeAsync()
    {
        var seeded = await SeedQaAsync();
        Room.Set(seeded.DeckId, QaRoomRules.For(QaSettings.Default, QaSlideSwitch.On, new QaRoundState(seeded.RoundId.ToString(), 1)));
        return seeded;
    }

    private async Task<GuestClient> JoinAsync(SeededQa seeded)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", seeded.Code);
        return guest;
    }

    private async Task<PollRound> RoundAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollRounds.AsNoTracking().SingleAsync(r => r.Id == roundId);
    }

    private async Task<int> QuestionCountAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Questions.AsNoTracking().CountAsync(q => q.RoundId == roundId);
    }

    private async Task<List<string>> OptionTextsAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().PollOptions.AsNoTracking()
            .Where(o => o.RoundId == roundId).OrderBy(o => o.Position).Select(o => o.Text).ToListAsync();
    }

    // Runs one action, awaited, just before the ask's own insert of its option, once: the other writer commits first.
    private sealed class CompetingInsert : DbCommandInterceptor
    {
        private readonly Lock _lock = new();
        private Func<Task>? _action;

        public void Arm(Func<Task> action)
        {
            lock (_lock)
            {
                _action = action;
            }
        }

        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            await RunAsync(command.CommandText);
            return result;
        }

        public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            await RunAsync(command.CommandText);
            return result;
        }

        private async Task RunAsync(string sql)
        {
            Func<Task>? action;
            lock (_lock)
            {
                if (_action == null || !sql.Contains("INSERT INTO \"PollOptions\"", StringComparison.Ordinal))
                {
                    return;
                }
                action = _action;
                _action = null;
            }
            await action();
        }
    }
}
