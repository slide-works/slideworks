using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// A start and a move at the same moment (SW-619 C5): the start route and the arrival rule both real, one of them held at
// each point where the other can get in.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollRaceTests : QuickPollActionFixture
{
    public enum Held
    {
        TheStartBeforeItsLock,
        TheStartAfterItReadThePosition,
        TheStartAfterItsCommit,
        TheMoveBeforeItsLock,
    }

    // A gate holds one call, once, so each test has its own.
    private Gate _lockGate = new();
    private Gate _refreshGate = new();
    private Gate _readGate = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.Decorate<ILiveLocks>((_, inner) => new HeldLocks(inner, () => _lockGate));
        services.Decorate<IAudienceRelay>((_, inner) => new HeldRefresh(inner, () => _refreshGate));
    }

    [SetUp]
    public void NewGates() => (_lockGate, _refreshGate, _readGate) = (new Gate(), new Gate(), new Gate());

    [TearDown]
    public void LetThemGo()
    {
        _lockGate.Release();
        _refreshGate.Release();
        _readGate.Release();
        Presentations.AfterNextGet(null);
    }

    [TestCase(Held.TheStartBeforeItsLock, HttpStatusCode.Conflict)]
    [TestCase(Held.TheStartAfterItReadThePosition, HttpStatusCode.OK)]
    [TestCase(Held.TheStartAfterItsCommit, HttpStatusCode.OK)]
    [TestCase(Held.TheMoveBeforeItsLock, HttpStatusCode.Conflict)]
    public async Task Start_WhenThePresenterMovesAtOnce_ShouldNeverStayOpen(Held held, HttpStatusCode expected)
    {
        var deck = await LiveDeckAsync();
        var name = LiveKeys.QuickPollLock(deck.DeckId);

        var (start, move) = held switch
        {
            Held.TheStartBeforeItsLock => await HoldTheStartBeforeItsLockAsync(deck, name),
            Held.TheStartAfterItReadThePosition => await HoldTheStartAfterItsReadAsync(deck, name),
            Held.TheStartAfterItsCommit => await HoldTheStartAfterItsCommitAsync(deck),
            _ => await HoldTheMoveAsync(deck, name),
        };
        await Bounded.AwaitAsync(move, "the move");
        await Bounded.AwaitAsync(start, "the start");
        using var response = await start;

        response.StatusCode.ShouldBe(expected, await response.Content.ReadAsStringAsync());
        var polls = await PollsAsync(deck.DeckId);
        var rounds = await RoundsAsync(deck.DeckId);
        if (expected == HttpStatusCode.OK)
        {
            var quick = polls.ShouldHaveSingleItem();
            quick.DismissedAt.ShouldNotBeNull("it is still the current poll of a slide the presenter left");
            rounds.ShouldHaveSingleItem().ClosedAt.ShouldNotBeNull();
            Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        }
        else
        {
            (await RefusalAsync(response)).Error.ShouldBe("slide_moved");
            polls.ShouldBeEmpty();
            rounds.ShouldBeEmpty();
        }
    }

    // The presenter moves, and the arrival rule runs right through, before the start has asked for its lock.
    private async Task<(Task<HttpResponseMessage>, Task)> HoldTheStartBeforeItsLockAsync(SeededPoll deck, string name)
    {
        _lockGate.Arm(name);
        var start = StartAsync(deck.DeckId);
        await _lockGate.EnteredAsync();
        await Bounded.AwaitAsync(MoveAsync(deck.DeckId, deck.Slide), "the move");
        _lockGate.Release();
        return (start, Task.CompletedTask);
    }

    // The start has read the slide it was asked on and holds its lock; the arrival rule gets as far as asking for it.
    private async Task<(Task<HttpResponseMessage>, Task)> HoldTheStartAfterItsReadAsync(SeededPoll deck, string name)
    {
        _readGate.Arm(deck.DeckId);
        Presentations.AfterNextGet(_readGate.PassAsync);
        var start = StartAsync(deck.DeckId);
        await _readGate.EnteredAsync();
        _lockGate.Arm(name);
        var move = MoveAsync(deck.DeckId, deck.Slide);
        await _lockGate.EnteredAsync();
        _lockGate.Release();
        _readGate.Release();
        return (start, move);
    }

    // The poll is stored and the lock free, but the start has told nobody yet.
    private async Task<(Task<HttpResponseMessage>, Task)> HoldTheStartAfterItsCommitAsync(SeededPoll deck)
    {
        _refreshGate.Arm(deck.DeckId);
        var start = StartAsync(deck.DeckId);
        await _refreshGate.EnteredAsync();
        await Bounded.AwaitAsync(MoveAsync(deck.DeckId, deck.Slide), "the move");
        _refreshGate.Release();
        return (start, Task.CompletedTask);
    }

    // The presenter has moved, but the arrival rule is late: the start reads the new position and is refused.
    private async Task<(Task<HttpResponseMessage>, Task)> HoldTheMoveAsync(SeededPoll deck, string name)
    {
        _lockGate.Arm(name);
        var move = MoveAsync(deck.DeckId, deck.Slide);
        await _lockGate.EnteredAsync();
        var start = StartAsync(deck.DeckId);
        await Bounded.AwaitAsync(start, "the start");
        _lockGate.Release();
        return (start, move);
    }

    private async Task<IReadOnlyList<QuickPoll>> PollsAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.QuickPolls.AsNoTracking().Where(q => q.DeckId == deckId).ToListAsync();
    }

    private sealed class HeldLocks(ILiveLocks inner, Func<Gate> gate) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            await gate().PassAsync(name);
            return await inner.AcquireAsync(name, ct);
        }
    }

    private sealed class HeldRefresh(IAudienceRelay inner, Func<Gate> gate) : IAudienceRelay
    {
        public Task<AudienceState?> CurrentAsync(string deckId, string? language) => inner.CurrentAsync(deckId, language);

        public Task StartedAsync(string deckId) => inner.StartedAsync(deckId);

        public Task EndedAsync(string deckId) => inner.EndedAsync(deckId);

        public async Task RefreshAsync(string deckId)
        {
            await gate().PassAsync(deckId);
            await inner.RefreshAsync(deckId);
        }
    }
}
