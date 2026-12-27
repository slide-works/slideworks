using System.Data.Common;
using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// Names taken at the same moment (C8). The writers are held after their reads, as they ask for their turn to write, so both
// decide on what was there before either wrote: the race is made, not hoped for. The app's warnings and errors are captured.
[TestFixture]
public class QuizNameRaceTests : PollTestFixture
{
    private readonly Rendezvous _rendezvous = new();
    private readonly CapturingLoggerProvider _log = new();

    private QuizRowSeed Quiz => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakeQuizChanges.AddTo(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_rendezvous));
        services.AddSingleton<IQuizNameGate>(provider => new MeetingGate(_rendezvous, ActivatorUtilities.CreateInstance<QuizNameGate>(provider)));
        // Warnings and errors, where a clash is told: capturing every command would be most of the burst's time.
        services.AddSingleton<ILoggerFactory>(new LoggerFactory([_log], new LoggerFilterOptions { MinLevel = LogLevel.Warning }));
    }

    [Test]
    public async Task Name_WhenTwoGuestsWantIt_ShouldGoToOne()
    {
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        _rendezvous.Expect(2);

        var results = await Task.WhenAll(
            _rendezvous.HeldAsync(() => SetNameAsync(seeded, "guest-ploy", "Zanzibar")),
            _rendezvous.HeldAsync(() => SetNameAsync(seeded, "guest-noor", "ＺＡＮＺＩＢＡＲ")));

        _rendezvous.Arrived.ShouldBe(2);
        var accepted = results.OfType<QuizNameResult.Accepted>().ShouldHaveSingleItem();
        var taken = results.OfType<QuizNameResult.Taken>().ShouldHaveSingleItem();
        QuizNames.KeyOf(taken.Suggestion).ShouldBe("zanzibar 2");
        (await PlayersAsync(seeded)).ShouldHaveSingleItem().Name.ShouldBe(accepted.Name);
        (await RevisionAsync(run.Id)).ShouldBe(run.Revision + 1);
        // The clash is logged by the database layer, and the name is in none of it.
        _log.Lines.ShouldContain(line => line.Contains("QuizPlayers", StringComparison.Ordinal) && line.Contains("Exception", StringComparison.Ordinal));
        _log.Lines.ShouldNotContain(line => line.Contains("zanzibar", StringComparison.OrdinalIgnoreCase) || line.Contains("ＺＡＮＺＩＢＡＲ", StringComparison.Ordinal));
    }

    // A double tap, or two tabs: the second finds its own name, and is not told it is taken.
    [Test]
    public async Task Name_WhenOneGuestSendsItTwiceAtOnce_ShouldBeAcceptedBothTimes()
    {
        var seeded = await SeedQuizAsync();
        _rendezvous.Expect(2);

        var results = await Task.WhenAll(
            _rendezvous.HeldAsync(() => SetNameAsync(seeded, "guest-ploy", "Ploy")),
            _rendezvous.HeldAsync(() => SetNameAsync(seeded, "guest-ploy", "Ploy")));

        _rendezvous.Arrived.ShouldBe(2);
        results.ShouldAllBe(result => result == new QuizNameResult.Accepted("Ploy"));
        (await PlayersAsync(seeded)).ShouldHaveSingleItem();
    }

    [Test]
    public async Task Ensure_WhenCalledTwice_ShouldMakeOneRow()
    {
        var seeded = await SeedQuizAsync();

        var players = await Task.WhenAll(EnsureAsync(seeded, "guest-ploy"), EnsureAsync(seeded, "guest-ploy"));
        var later = await EnsureAsync(seeded, "guest-ploy");

        var row = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        players.Append(later).Select(p => $"{p.Id} {p.Name}").ShouldAllBe(p => p == $"{row.Id} {row.Name}");
        row.Assigned.ShouldBeTrue();
        row.FromQuestion.ShouldBe(2);
    }

    // The first batch is held before its write, so the rest of the room queues behind it.
    [Test]
    public async Task Ask_WhenARoomQueues_ShouldNameItInBatches()
    {
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var naming = Factory.Services.GetRequiredService<IQuizNaming>();
        _rendezvous.HoldNext();

        var first = naming.NameAsync(seeded.SessionId, "guest-0", 2);
        await _rendezvous.Held.EnteredAsync();
        var room = Enumerable.Range(1, 150).Select(i => naming.NameAsync(seeded.SessionId, $"guest-{i}", 2)).ToList();
        var again = naming.NameAsync(seeded.SessionId, "guest-7", 3);
        naming.Ask(seeded.SessionId, "guest-asked", 2);
        _rendezvous.Held.Release();
        await Bounded.AwaitAsync(Factory.Services.GetRequiredService<QuizNaming>().DrainAsync(), "the queue");

        again.ShouldBeSameAs(room[6]);
        var players = await PlayersAsync(seeded);
        players.Count.ShouldBe(152);
        players.Select(p => p.NameKey).Distinct().Count().ShouldBe(152);
        players.Single(p => p.GuestId == "guest-7").FromQuestion.ShouldBe(2);
        (await first).Name.ShouldBe(players.Single(p => p.GuestId == "guest-0").Name);
        // One, then a full batch, then the rest.
        (await RevisionAsync(run.Id)).ShouldBe(run.Revision + 3);
        Factory.Services.GetRequiredService<FakeQuizChanges>().MarkedFor(seeded.DeckId).Count.ShouldBe(3);
    }

    // A session that isn't there can't have players: the write fails, and only ids are told.
    [Test]
    public async Task Ask_WhenTheWriteFails_ShouldLogTheSessionAndNoGuest()
    {
        var sessionId = Guid.NewGuid();
        var naming = Factory.Services.GetRequiredService<QuizNaming>();

        naming.Ask(sessionId, "guest-nowhere", 1);
        await Bounded.AwaitAsync(naming.DrainAsync(), "the queue");

        _log.Lines.ShouldContain(line => line.Contains("QuizNaming", StringComparison.Ordinal) && line.Contains(sessionId.ToString(), StringComparison.Ordinal));
        _log.Lines.ShouldNotContain(line => line.Contains("guest-nowhere", StringComparison.Ordinal));
    }

    [Test]
    public async Task Stop_WhenNamesAreQueued_ShouldWaitForThem()
    {
        var seeded = await SeedQuizAsync();
        var naming = Factory.Services.GetRequiredService<QuizNaming>();
        _rendezvous.HoldNext();
        naming.Ask(seeded.SessionId, "guest-ploy", 1);
        await _rendezvous.Held.EnteredAsync();
        naming.Ask(seeded.SessionId, "guest-noor", 1);

        var stopping = naming.StopAsync(CancellationToken.None);
        var stoppedEarly = stopping.IsCompleted;
        _rendezvous.Held.Release();
        await Bounded.AwaitAsync(stopping, "the stop");

        stoppedEarly.ShouldBeFalse();
        (await PlayersAsync(seeded)).Count.ShouldBe(2);
    }

    // Someone else gets one of the batch's names between its choosing and its writing.
    [Test]
    public async Task Ensure_WhenTheNameIsTakenMeanwhile_ShouldGiveAnother()
    {
        var seeded = await SeedQuizAsync();
        string? squatted = null;
        _rendezvous.BeforeWrite(async pending =>
        {
            squatted = pending.Name;
            await Quiz.PlayerAsync(seeded.SessionId, "guest-noor", pending.Name);
        });

        var player = await EnsureAsync(seeded, "guest-ploy");

        squatted.ShouldNotBeNull();
        player.Name.ShouldNotBe(squatted);
        (await PlayersAsync(seeded)).Select(p => p.Name).ShouldBe([squatted, player.Name], ignoreOrder: true);
    }

    // Whichever is written first, the other reads again: the presenter's refusal is never lost.
    [Test]
    public async Task Rename_WhenTheGuestPicksAnotherNameAtOnce_ShouldKeepTheRefusal()
    {
        var seeded = await SeedQuizAsync();
        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest-ploy", "Ploy");
        _rendezvous.Expect(2);

        await Task.WhenAll(
            _rendezvous.HeldAsync(() => SetNameAsync(seeded, "guest-ploy", "Noor")),
            _rendezvous.HeldAsync(() => WithPlayersAsync(players => players.RenameAsync(seeded.DeckId, seeded.Slide, player.Id.ToString()))));

        _rendezvous.Arrived.ShouldBe(2);
        var row = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        row.RefusedKeys.ShouldHaveSingleItem().ShouldBeOneOf("ploy", "noor");
        row.RefusedKeys.ShouldNotContain(row.NameKey);
    }

    // A question opens and the whole room reads its phones at once.
    [Test]
    public async Task Ensure_WhenHundredsAreAssignedAtOnce_ShouldGiveEachTheirOwnName()
    {
        const int room = 500;
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var watch = Stopwatch.StartNew();

        var assigning = Task.WhenAll(Enumerable.Range(0, room).Select(i => Task.Run(() => EnsureAsync(seeded, $"guest-{i}"))));
        await Bounded.AwaitAsync(assigning, "assigning the room's names", TimeSpan.FromSeconds(90));
        var players = await assigning;

        await TestContext.Progress.WriteLineAsync($"{room} names assigned in {watch.ElapsedMilliseconds} ms");
        players.Select(p => p.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count().ShouldBe(room);
        (await PlayersAsync(seeded)).Count.ShouldBe(room);
        // Once a batch, not once a guest.
        (await RevisionAsync(run.Id)).ShouldBeInRange(run.Revision + (room / QuizNaming.BATCH), run.Revision + room - 1);
    }

    // Two quizzes in one talk: every name raises both runs, and no writer may hold one while it waits for the other.
    [Test]
    public async Task Ensure_WhenTwoQuizzesHaveARun_ShouldFailNobody()
    {
        const int room = 400;
        var seeded = await SeedQuizAsync();
        var other = await DbAsync(db => db.Slides.AsNoTracking()
            .Where(s => s.DeckId == seeded.DeckId && s.Position == seeded.OtherSlide - 1 && s.DeletedAt == null)
            .Select(s => s.Id).SingleAsync());
        await Quiz.QuizAsync(other);
        var first = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId);
        var second = await Quiz.RunAsync(other, seeded.SessionId);

        var assigning = Task.WhenAll(Enumerable.Range(0, room).Select(i => Task.Run(() => EnsureAsync(seeded, $"guest-{i}"))));
        await Bounded.AwaitAsync(assigning, "assigning the room's names", TimeSpan.FromSeconds(90));
        var players = await assigning;

        players.Select(p => p.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count().ShouldBe(room);
        var raised = await RevisionAsync(first.Id) - first.Revision;
        raised.ShouldBeGreaterThanOrEqualTo(room / QuizNaming.BATCH);
        (await RevisionAsync(second.Id)).ShouldBe(second.Revision + raised);
    }

    // The answer writer's transaction, open: the round's lock and the answer row written, not yet committed.
    [Test]
    [NeedsPostgres]
    public async Task Rename_WhileThePlayersAnswerIsBeingWritten_ShouldGoThroughAndKeepTheAnswer()
    {
        var seeded = await SeedQuizAsync();
        var run = await Quiz.RunAsync(seeded.SlideId, seeded.SessionId, step: 1);
        var player = await Quiz.PlayerAsync(seeded.SessionId, "guest-ploy", "Ploy");
        var round = await Quiz.OpenAsync(run, 1);
        await using var writing = Factory.Services.CreateAsyncScope();
        var db = writing.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(Features.Polls.Polls.RoundLock(round.Id));
        db.PollAnswers.Add(new PollAnswer { RoundId = round.Id, GuestId = "guest-ploy", Picks = [0], ElapsedMs = 100, Revision = 1, UpdatedAt = Clock.GetUtcNow() });
        await db.SaveChangesAsync();

        var renaming = WithPlayersAsync(players => players.RenameAsync(seeded.DeckId, seeded.Slide, player.Id.ToString()));
        await Bounded.AwaitAsync(renaming, "the rename beside an open answer", Gate.DefaultLimit);
        await transaction.CommitAsync();

        var row = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        row.Id.ShouldBe(player.Id);
        row.Name.ShouldNotBe("Ploy");
        (await DbAsync(read => read.PollAnswers.AsNoTracking().CountAsync(a => a.RoundId == round.Id && a.GuestId == row.GuestId))).ShouldBe(1);
        (await RevisionAsync(run.Id)).ShouldBe(run.Revision + 1);
    }

    private async Task<SeededPoll> SeedQuizAsync()
    {
        var seeded = await SeedPollAsync();
        await Quiz.QuizAsync(seeded.SlideId);
        return seeded;
    }

    private async Task<T> WithPlayersAsync<T>(Func<IQuizPlayers, Task<T>> act)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await act(scope.ServiceProvider.GetRequiredService<IQuizPlayers>());
    }

    private Task<QuizNameResult> SetNameAsync(SeededPoll seeded, string guestId, string name)
        => WithPlayersAsync(players => players.SetNameAsync(seeded.DeckId, seeded.SessionId, guestId, name));

    private Task<QuizPlayer> EnsureAsync(SeededPoll seeded, string guestId)
        => WithPlayersAsync(players => players.EnsureAsync(seeded.SessionId, guestId, 2));

    private async Task<T> DbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task<List<QuizPlayer>> PlayersAsync(SeededPoll seeded)
        => DbAsync(db => db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == seeded.SessionId).ToListAsync());

    private Task<int> RevisionAsync(Guid runId)
        => DbAsync(db => db.QuizRuns.AsNoTracking().Where(r => r.Id == runId).Select(r => r.Revision).SingleAsync());

    // The app's gate, with the meeting before it: a turn held while waiting for the other writer would never let it come.
    private sealed class MeetingGate(Rendezvous rendezvous, IQuizNameGate gate) : IQuizNameGate
    {
        public async Task<IDisposable> EnterAsync()
        {
            await rendezvous.Held.PassAsync(Rendezvous.HELD_KEY);
            await rendezvous.MeetAsync();
            return await gate.EnterAsync();
        }
    }

    // Holds each call made through HeldAsync before its first write, until as many as expected have got there; nothing else
    // the app does is held by that. HoldNext holds the next write, whoever's, and BeforeWrite acts once, as a transaction
    // with new players starts.
    private sealed class Rendezvous : DbTransactionInterceptor
    {
        private readonly AsyncLocal<Flow?> _held = new();
        private TaskCompletionSource _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private Func<QuizPlayer, Task>? _beforeWrite;
        private int _expected = 1;
        private int _arrived;

        public int Arrived => _arrived;

        public Gate Held { get; } = new();

        public const string HELD_KEY = "write";

        public void HoldNext() => Held.Arm(HELD_KEY);

        public void Expect(int writers)
        {
            _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
            (_expected, _arrived) = (writers, 0);
        }

        public void BeforeWrite(Func<QuizPlayer, Task> act) => _beforeWrite = act;

        public async Task<T> HeldAsync<T>(Func<Task<T>> call)
        {
            _held.Value = new Flow();
            return await call();
        }

        public async Task MeetAsync()
        {
            if (_held.Value is { Met: false } held)
            {
                held.Met = true;
                if (Interlocked.Increment(ref _arrived) == _expected)
                {
                    _all.TrySetResult();
                }
                await Bounded.AwaitAsync(_all.Task, "the writers meeting", Gate.DefaultLimit);
            }
        }

        public override async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(
            DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
        {
            var added = eventData.Context!.ChangeTracker.Entries<QuizPlayer>().Where(e => e.State == EntityState.Added).ToList();
            if (added.Count > 0 && Interlocked.Exchange(ref _beforeWrite, null) is { } act)
            {
                await act(added[0].Entity);
            }
            return result;
        }

        private sealed class Flow
        {
            public bool Met { get; set; }
        }
    }
}
