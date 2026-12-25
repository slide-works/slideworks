using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

// SW-1806: a join returns only once its own guest's AudienceJoin row can be read, because the guest's next request is
// refused without it. The roster batches rows, so a join's row may be saved by another join: each test holds that save open.
[TestFixture]
[CancelAfter(60000)]
public class AudienceRosterSaveTests : ApiTestFixture
{
    // How long a join is watched while its row's save is held. A join that does not wait returns in milliseconds.
    private static readonly TimeSpan _watched = TimeSpan.FromSeconds(1);

    private readonly JoinSaveHold _save = new();
    // A gate holds once, so each test has its own.
    private Gate _gate = null!;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeQaRounds.AddTo(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_save));
    };

    [SetUp]
    public void NewGate() => _gate = new Gate();

    [TearDown]
    public void ReleaseHeld()
    {
        _gate.Release();
        _save.Release();
    }

    [Test]
    public async Task JoinAsync_WhenAnotherJoinTookItsRowIntoItsSave_ShouldNotReturnBeforeTheRowIsSaved()
    {
        var (deck, session, roster) = await OpenRosterAsync();
        var guest = NewGuest();
        var other = NewGuest();
        var (first, second) = await HoldFirstWhileSecondSavesAsync(roster, deck, session, guest, other);

        var returnedEarly = await ReturnsAsync(first);
        _save.Release();
        await Bounded.AwaitAsync(Task.WhenAll(first, second), "Both joins");

        returnedEarly.ShouldBeFalse("the join returned while the save that holds its guest's row was still open");
        (await JoinRowsAsync(session)).Order().ShouldBe(new[] { guest, other }.Order());
    }

    [Test]
    public async Task JoinAsync_WhenTheSaveHoldingItsRowFails_ShouldSaveTheRowItself()
    {
        var (deck, session, roster) = await OpenRosterAsync();
        var guest = NewGuest();
        var other = NewGuest();
        var (first, second) = await HoldFirstWhileSecondSavesAsync(roster, deck, session, guest, other);

        var returnedEarly = await ReturnsAsync(first);
        _save.Fail();
        await Should.ThrowAsync<InvalidOperationException>(() => second);
        await Bounded.AwaitAsync(first, "The first join");

        returnedEarly.ShouldBeFalse("the join returned while the save that holds its guest's row was still open");
        (await JoinRowsAsync(session)).ShouldContain(guest);
    }

    [Test]
    public async Task JoinAsync_WhenItsOwnSaveFails_ShouldThrowAndSaveOnTheNextJoin()
    {
        var (deck, session, roster) = await OpenRosterAsync();
        var guest = NewGuest();
        _save.Arm();
        var first = roster.JoinAsync(deck, session, guest, "tab-1");
        await _save.EnteredAsync();
        _save.Fail();
        await Should.ThrowAsync<InvalidOperationException>(() => first);

        await roster.JoinAsync(deck, session, guest, "tab-1");

        (await JoinRowsAsync(session)).ShouldBe([guest]);
    }

    [Test]
    public async Task JoinAsync_WhenTheSameGuestsFirstConnectionIsStillSaving_ShouldNotReturnBeforeTheRowIsSaved()
    {
        var (deck, session, roster) = await OpenRosterAsync();
        var guest = NewGuest();
        _save.Arm();
        var first = roster.JoinAsync(deck, session, guest, "tab-1");
        await _save.EnteredAsync();

        var second = roster.JoinAsync(deck, session, guest, "tab-2");
        var returnedEarly = await ReturnsAsync(second);
        _save.Release();
        await Bounded.AwaitAsync(Task.WhenAll(first, second), "Both joins");

        returnedEarly.ShouldBeFalse("the second connection returned before the guest's row was saved");
        (await JoinRowsAsync(session)).ShouldBe([guest]);
    }

    // Go live again after an End, with a join in flight: the join read the closed deck's marker before the new session opened,
    // and Go live then took the guest's row into its own save.
    [Test]
    public async Task JoinAsync_WhenTheSessionOpensWhileItJoins_ShouldNotReturnBeforeTheRowIsSaved()
    {
        var (deck, session, roster) = await OpenRosterAsync();
        await roster.ClosedAsync(deck, Guid.NewGuid().ToString());
        var guest = NewGuest();
        _gate.Arm($"get-after:{LiveKeys.RosterSession(deck)}");
        var joining = Task.Run(() => roster.JoinAsync(deck, session, guest, "tab-1"));
        await _gate.EnteredAsync();
        _save.Arm();
        var opening = roster.OpenedAsync(deck, session);
        await _save.EnteredAsync();

        _gate.Release();
        var returnedEarly = await ReturnsAsync(joining);
        _save.Release();
        await Bounded.AwaitAsync(Task.WhenAll(joining, opening), "The join and Go live");

        returnedEarly.ShouldBeFalse("the join returned before Go live had saved the guest's row");
        (await JoinRowsAsync(session)).ShouldBe([guest]);
    }

    // The first join is held between adding itself to the roster and counting who has no row yet, so the second join takes
    // both rows. The second join's save is then held, and the first join carries on.
    private async Task<(Task<int> First, Task<int> Second)> HoldFirstWhileSecondSavesAsync(AudienceRoster roster, string deck, string session, string guest, string other)
    {
        _gate.Arm($"get-after:{LiveKeys.RosterSession(deck)}");
        var first = Task.Run(() => roster.JoinAsync(deck, session, guest, "first"));
        await _gate.EnteredAsync();
        _save.Arm();
        var second = roster.JoinAsync(deck, session, other, "second");
        await _save.EnteredAsync();
        _gate.Release();
        return (first, second);
    }

    private static async Task<bool> ReturnsAsync(Task join) => await Task.WhenAny(join, Task.Delay(_watched)) == join;

    private static string NewGuest() => Guid.NewGuid().ToString("N");

    // A roster of its own over a gated store and the app's database, with the deck's live session open.
    private async Task<(string Deck, string Session, AudienceRoster Roster)> OpenRosterAsync()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.IsSuccessStatusCode.ShouldBeTrue();
        var session = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("sessionId").GetString()!;
        var roster = new AudienceRoster(Factory.Services.GetRequiredService<IServiceScopeFactory>(), Factory.Services.GetRequiredService<IAudienceEvents>(),
            new GatedLiveStore(new InMemoryLiveStore(Clock), _gate), new InMemoryLiveLocks(Clock, LiveLockTiming.Default),
            new InMemoryLiveSeq(Clock), new InMemoryLivePods(), Clock, NullLogger<AudienceRoster>.Instance);
        await roster.OpenedAsync(deck, session);
        return (deck, session, roster);
    }

    private async Task<List<string>> JoinRowsAsync(string session)
    {
        var id = Guid.Parse(session);
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().AudienceJoins.Where(j => j.SessionId == id).Select(j => j.GuestId).ToListAsync();
    }
}
