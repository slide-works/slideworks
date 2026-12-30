using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// What the tests of a quick poll that is left share (SW-619 C5): the gone event counted, so that a retry can be awaited,
// and a lock or a telling of the screens that a test can hold or fail. Each test makes its own deck.
public abstract class QuickPollLeavingFixture : QuickPollActionFixture
{
    // A gate holds one call, once, so each test has its own.
    private Gate _lockGate = new();

    protected Gate LockGate => _lockGate;

    // Lock names that are refused once.
    protected ConcurrentDictionary<string, bool> RefusedLocks { get; } = new();

    // Decks whose next gone event fails.
    protected ConcurrentDictionary<string, bool> RefusedGone { get; } = new();

    // The gone events that went out, by deck.
    protected CallCounter Told { get; } = new();

    protected QuickPollArrivals Arrivals => Factory.Services.GetRequiredService<QuickPollArrivals>();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.Decorate<ILiveLocks>((_, inner) => new WatchedLocks(inner, () => _lockGate, RefusedLocks));
        services.Decorate<IQuickGonePublisher>((_, inner) => new CountedGone(inner, Told, RefusedGone));
    }

    [SetUp]
    public void NewLockGate() => _lockGate = new Gate();

    [TearDown]
    public void LetTheLockGo()
    {
        _lockGate.Release();
        RefusedLocks.Clear();
        RefusedGone.Clear();
    }

    // The deck's activity, newest first. A move onto the poll slide also opens its poll, so an entry of ours may not be the
    // newest one.
    protected async Task<IReadOnlyList<string?>> SummariesAsync(string deckId)
        => [.. (await DeckSeed.ActivityAsync(Client, deckId)).Select(e => e.GetProperty("summary").GetString())];

    protected async Task<bool> IsKeptAsync(QuickPoll quick)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<QuickPollRows>().IsKeptAsync(quick);
    }

    // Closed, dismissed, with these answers in its one round.
    protected async Task ShouldBeClosedWithAsync(QuickPoll quick, int answered)
    {
        var stored = await RowAsync(quick.Id);
        stored.DismissedAt.ShouldNotBeNull();
        var round = (await RoundsAsync(quick.DeckId)).ShouldHaveSingleItem();
        round.ClosedAt.ShouldNotBeNull();
        round.Final!.Answered.ShouldBe(answered);
        (await IsKeptAsync(stored)).ShouldBe(answered > 0);
    }

    protected async Task ShouldBeOpenAsync(QuickPoll quick)
    {
        (await RowAsync(quick.Id)).DismissedAt.ShouldBeNull();
        (await RoundsAsync(quick.DeckId)).ShouldHaveSingleItem().ClosedAt.ShouldBeNull();
    }

    private sealed class WatchedLocks(ILiveLocks inner, Func<Gate> gate, ConcurrentDictionary<string, bool> refused) : ILiveLocks
    {
        public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            await gate().PassAsync(name);
            return refused.TryRemove(name, out _)
                ? throw new LiveUnavailableException($"No lock {name}.", null)
                : await inner.AcquireAsync(name, ct);
        }
    }

    private sealed class CountedGone(IQuickGonePublisher inner, CallCounter told, ConcurrentDictionary<string, bool> refused) : IQuickGonePublisher
    {
        public async Task PublishGoneAsync(string deckId, int slide, Guid quickId)
        {
            if (refused.TryRemove(deckId, out _))
            {
                throw new LiveUnavailableException("The gone event failed.", null);
            }
            await inner.PublishGoneAsync(deckId, slide, quickId);
            told.Record(deckId);
        }
    }
}

// The arrival rule (SW-619 C5): a quick poll never outlives its slide, whoever moves and however fast. Moves are told to
// the observers as SW-4's registry tells them.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollArrivalTests : QuickPollLeavingFixture
{
    [Test]
    public async Task Move_WhenAQuickPollIsOpen_ShouldCloseItAndKeepItsAnswers()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 2);

        await MoveAsync(deck.DeckId, deck.Slide);

        await ShouldBeClosedWithAsync(quick, 2);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        (await SummariesAsync(deck.DeckId)).ShouldContain("closed a quick poll on slide 1 with 2 answers");
    }

    [Test]
    public async Task Move_WhenAResultIsShowing_ShouldDismissIt()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);
        await MoveAsync(deck.DeckId, deck.Slide);

        await ShouldBeClosedWithAsync(quick, 1);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        (await SummariesAsync(deck.DeckId)).ShouldNotContain(s => s!.Contains("quick poll"));
    }

    [Test]
    public async Task Move_WhenOnlyTheStepChanges_ShouldLeaveItOpen()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);

        await MoveAsync(deck.DeckId, SLIDE, step: 1);

        await ShouldBeOpenAsync(quick);
        Gone.GoneFor(deck.DeckId).ShouldBeEmpty();
    }

    [Test]
    public async Task Move_WhenComingBack_ShouldNotReopenIt()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);

        await MoveAsync(deck.DeckId, deck.Slide);
        await MoveAsync(deck.DeckId, SLIDE);

        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task Move_WhenTheFirstTryFails_ShouldCloseItOnARetry()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 1);
        RefusedLocks[LiveKeys.QuickPollLock(deck.DeckId)] = true;

        await MoveAsync(deck.DeckId, deck.Slide);
        await ShouldBeOpenAsync(quick);
        Clock.Advance(QuickPollArrivals.Retries[0]);
        await Told.WhenCalledAsync(deck.DeckId, 1);

        await ShouldBeClosedWithAsync(quick, 1);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    // The poll is dismissed by then, so a retry finds nothing to close and still has to say it is gone.
    [Test]
    public async Task Move_WhenTellingTheScreensFails_ShouldSayItOnARetry()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        RefusedGone[deck.DeckId] = true;

        await MoveAsync(deck.DeckId, deck.Slide);
        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBeEmpty();
        Clock.Advance(QuickPollArrivals.Retries[0]);
        await Told.WhenCalledAsync(deck.DeckId, 1);

        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    // As a start does: it holds the lock while the presenter moves, and writes its poll on the slide it read before.
    [Test]
    public async Task Move_WhenAStartHoldsTheLock_ShouldCloseWhatItOpened()
    {
        var deck = await LiveDeckAsync();
        var name = LiveKeys.QuickPollLock(deck.DeckId);
        var start = await Factory.Services.GetRequiredService<ILiveLocks>().AcquireAsync(name);
        LockGate.Arm(name);

        var move = MoveAsync(deck.DeckId, deck.Slide);
        await LockGate.EnteredAsync();
        var (quick, _) = await OpenAsync(deck);
        move.IsCompleted.ShouldBeFalse();
        LockGate.Release();
        await start.DisposeAsync();
        await Bounded.AwaitAsync(move, "the move");

        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task Move_WhenTheRuleHasToWait_ShouldNotHoldUpTheMove()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        var name = LiveKeys.QuickPollLock(deck.DeckId);
        var held = await Factory.Services.GetRequiredService<ILiveLocks>().AcquireAsync(name);
        LockGate.Arm(name);

        var move = MoveAsync(deck.DeckId, deck.Slide);
        await LockGate.EnteredAsync();
        Clock.Advance(QuickPollArrivals.Wait);
        await Bounded.AwaitAsync(move, "the move");
        await ShouldBeOpenAsync(quick);
        LockGate.Release();
        await held.DisposeAsync();

        await Told.WhenCalledAsync(deck.DeckId, 1);
        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task Move_WhenTheyAreBackBeforeTheRuleRuns_ShouldLeaveItOpenUntilTheNextMove()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        Presentations.Set(SettablePresentations.At(deck.DeckId, deck.Slide, seq: 2));
        Presentations.Set(SettablePresentations.At(deck.DeckId, SLIDE, seq: 3));

        // The signal of the move away, then of the move back.
        await Arrivals.ArriveAsync(deck.DeckId);
        await Arrivals.ArriveAsync(deck.DeckId);
        await ShouldBeOpenAsync(quick);

        await MoveAsync(deck.DeckId, deck.Slide);
        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task Move_WhenASlideWasAddedAbove_ShouldFollowTheSlide()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "Ship it", position: 1);

        await MoveAsync(deck.DeckId, 2);
        await ShouldBeOpenAsync(quick);

        await MoveAsync(deck.DeckId, SLIDE);
        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBe([(2, quick.Id)]);
    }

    [Test]
    public async Task Move_WhenTheAskedOnSlideWasMoved_ShouldFollowTheSlide()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        await CallAsync("move_slide", new { deck = deck.DeckId, slide = SLIDE, to = deck.Slide });

        await MoveAsync(deck.DeckId, deck.Slide);
        await ShouldBeOpenAsync(quick);

        await MoveAsync(deck.DeckId, SLIDE);
        await ShouldBeClosedWithAsync(quick, 0);
        Gone.GoneFor(deck.DeckId).ShouldBe([(deck.Slide, quick.Id)]);
    }

    // The same number now holds another slide, so staying on it is leaving.
    [Test]
    public async Task Move_WhenTheAskedOnSlideWasDeleted_ShouldCloseIt()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 1);
        await CallAsync("delete_slide", new { deck = deck.DeckId, slide = SLIDE });

        await MoveAsync(deck.DeckId, SLIDE, step: 1);

        await ShouldBeClosedWithAsync(quick, 1);
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
        (await SummariesAsync(deck.DeckId)).ShouldContain("closed a quick poll on a deleted slide with 1 answer");
    }

    [Test]
    public async Task Move_WhenTheDeckHasNoQuickPoll_ShouldWriteNothing()
    {
        var deck = await LiveDeckAsync();
        var before = await SnapshotAsync(deck.DeckId);

        // Past the last slide, so no slide's own poll opens as the presenter arrives.
        await MoveAsync(deck.DeckId, deck.Slide + 1);

        (await SnapshotAsync(deck.DeckId)).ShouldBe(before);
    }

    private async Task CallAsync(string tool, object arguments)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (isError, json) = await agent.CallToolAsync(tool, arguments);
        isError.ShouldBeFalse(json.ToString());
    }
}

// The same rule over SW-4's real registry and the hub: a jump from the phone remote is a move like any other.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollRemoteMoveTests : ApiTestFixture
{
    [Test]
    public async Task Move_WhenTheRemoteJumps_ShouldCloseIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        await using var presenter = await PresentationStates.ConnectAsync(Factory, SignedInAs);
        await presenter.JoinAsync(deck, "k-presenter");
        await using var phone = await PresentationStates.ConnectAsync(Factory, SignedInAs);
        await phone.JoinAsync(deck, "k-phone", "phone");
        var started = await Client.PostAsJsonAsync($"/api/decks/{deck}/quick-polls", new { slide = 1, preset = "yesNo" });
        var view = (await started.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("poll");
        var quickId = Guid.Parse(view.GetProperty("quick").GetProperty("id").GetString()!);

        await phone.UpdateAsync(deck, 3, 0);

        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId)).DismissedAt.ShouldNotBeNull();
    }
}
