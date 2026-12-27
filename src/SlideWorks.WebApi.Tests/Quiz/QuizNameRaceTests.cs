using System.Data.Common;
using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Quiz;

// Names taken at the same moment (C8). The writers are held after their reads, as their transactions start, so both decide
// on what was there before either wrote: the race is made, not hoped for. The app's warnings and errors are captured.
[TestFixture]
public class QuizNameRaceTests : PollTestFixture
{
    private readonly Rendezvous _rendezvous = new();
    private readonly CapturingLoggerProvider _log = new();

    private QuizRowSeed Quiz => new(Factory.Services);

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        services.ConfigureAppDbContext(options => options.AddInterceptors(_rendezvous));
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
        _rendezvous.Expect(2);

        var players = await Task.WhenAll(
            _rendezvous.HeldAsync(() => EnsureAsync(seeded, "guest-ploy")),
            _rendezvous.HeldAsync(() => EnsureAsync(seeded, "guest-ploy")));
        var later = await EnsureAsync(seeded, "guest-ploy");

        _rendezvous.Arrived.ShouldBe(2);
        var row = (await PlayersAsync(seeded)).ShouldHaveSingleItem();
        players.Append(later).Select(p => $"{p.Id} {p.Name}").ShouldAllBe(p => p == $"{row.Id} {row.Name}");
        row.Assigned.ShouldBeTrue();
        row.FromQuestion.ShouldBe(2);
    }

    // Someone else gets the suggested name between its choosing and its writing.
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

        var player = await _rendezvous.HeldAsync(() => EnsureAsync(seeded, "guest-ploy"));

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
        (await RevisionAsync(run.Id)).ShouldBe(run.Revision + room);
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

    // Holds the first transaction of each call made through HeldAsync, until as many as expected have got there. Nothing
    // else the app does is held.
    private sealed class Rendezvous : DbTransactionInterceptor
    {
        private readonly AsyncLocal<Held?> _held = new();
        private TaskCompletionSource _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private Func<QuizPlayer, Task>? _beforeWrite;
        private int _expected = 1;
        private int _arrived;

        public int Arrived => _arrived;

        public void Expect(int writers)
        {
            _all = new(TaskCreationOptions.RunContinuationsAsynchronously);
            (_expected, _arrived) = (writers, 0);
        }

        public void BeforeWrite(Func<QuizPlayer, Task> act)
        {
            Expect(1);
            _beforeWrite = act;
        }

        public async Task<T> HeldAsync<T>(Func<Task<T>> call)
        {
            _held.Value = new Held();
            return await call();
        }

        public override async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(
            DbConnection connection, TransactionStartingEventData eventData, InterceptionResult<DbTransaction> result, CancellationToken cancellationToken = default)
        {
            if (_held.Value is { Passed: false } held)
            {
                held.Passed = true;
                if (Interlocked.Increment(ref _arrived) == _expected)
                {
                    _all.TrySetResult();
                }
                await Bounded.AwaitAsync(_all.Task, "the writers meeting", Gate.DefaultLimit);
                if (Interlocked.Exchange(ref _beforeWrite, null) is { } act)
                {
                    var pending = eventData.Context!.ChangeTracker.Entries<QuizPlayer>().Single().Entity;
                    _held.Value = null;
                    await act(pending);
                }
            }
            return result;
        }

        private sealed class Held
        {
            public bool Passed { get; set; }
        }
    }
}
