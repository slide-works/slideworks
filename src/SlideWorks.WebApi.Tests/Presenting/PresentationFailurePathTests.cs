using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.LiveState;

namespace SlideWorks.WebApi.Tests.Presenting;

// Persist first (C5): when the state write is refused or the store throws, a join or leave changes no group and no index; the
// present:decks refresh runs before the state write and a failure of it fails the call with nothing written; and once the write
// succeeded the move is accepted even if the hub fan-out then fails. A join whose group add fails is rolled back (persisted
// first, then index and group), and a connection that closes while its join persists is serialised with it. Delivery is read
// through an ordered marker: the connection's own later successful join is the first state it may receive, so any state it was
// wrongly sent earlier would arrive ahead of it. No call cleans up (LeaveAllAsync marks a connection closed) before that check.
[TestFixture]
[CancelAfter(30000)]
public class PresentationFailurePathTests : ApiTestFixture
{
    private readonly List<PresentationStates> _connections = [];
    private readonly RecordingObserver _observer = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services
            .Decorate<ILiveStore>((_, inner) => new FaultyLiveStore(inner))
            .AddSingleton<IPresentationObserver>(_observer);
        FaultyGroups.Register(services);
    };

    private FaultyLiveStore Store => (FaultyLiveStore)Factory.Services.GetRequiredService<ILiveStore>();

    private FaultyGroups Groups => (FaultyGroups)Factory.Services.GetRequiredService<HubLifetimeManager<DeckHub>>();

    private IPresentations Registry => Factory.Services.GetRequiredService<IPresentations>();

    [TearDown]
    public async Task DisconnectAsync()
    {
        Store.RefuseStateWrites(false);
        Store.FailStateWrites(false);
        Store.FailDeckSetRefresh(false);
        Store.BeforeNextStateWrite(null);
        Groups.FailGroupAdds(false);
        Groups.FailStateSends(false);
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task Join_WhenTheWriteIsRefused_ShouldChangeNoMembershipAndNoGroup()
    {
        var (deck, presenter, joiner) = await PresenterAndSecondAsync();
        Store.RefuseStateWrites();

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.RefuseStateWrites(false);

        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        (await Registry.RoleOfAsync(deck, joiner.Connection.ConnectionId!)).ShouldBeNull();
        (await presenter.UpdateAsync(deck, 2, 0)).GetProperty("slide").GetInt32().ShouldBe(2);
        await ShouldReceiveNothingBeforeItsOwnJoinAsync(joiner, deck);
    }

    [Test]
    public async Task Join_WhenTheStoreThrows_ShouldChangeNoMembershipAndNoGroup()
    {
        var (deck, presenter, joiner) = await PresenterAndSecondAsync();
        Store.FailStateWrites();

        var failure = await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.FailStateWrites(false);

        failure.Message.ShouldContain("live_unavailable");
        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        await presenter.UpdateAsync(deck, 2, 0);
        await ShouldReceiveNothingBeforeItsOwnJoinAsync(joiner, deck);
    }

    // The index checks live in their own tests: LeaveAllAsync marks the connection closed, so no delivery check may follow it.
    [Test]
    public async Task Join_WhenTheWriteIsRefused_ShouldLeaveNothingIndexedForTheConnection()
    {
        var (deck, _, joiner) = await PresenterAndSecondAsync();
        Store.RefuseStateWrites();

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.RefuseStateWrites(false);

        (await Registry.LeaveAllAsync(joiner.Connection.ConnectionId!)).ShouldBeEmpty();
    }

    [Test]
    public async Task Join_WhenTheStoreThrows_ShouldLeaveNothingIndexedForTheConnection()
    {
        var (deck, _, joiner) = await PresenterAndSecondAsync();
        Store.FailStateWrites();

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.FailStateWrites(false);

        (await Registry.LeaveAllAsync(joiner.Connection.ConnectionId!)).ShouldBeEmpty();
    }

    [Test]
    public async Task Join_WhenTheGroupAddFails_ShouldLeaveNothingIndexedForTheConnection()
    {
        var (deck, _, joiner) = await PresenterAndSecondAsync();
        Groups.FailGroupAdds();

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Groups.FailGroupAdds(false);

        (await Registry.LeaveAllAsync(joiner.Connection.ConnectionId!)).ShouldBeEmpty();
    }

    [Test]
    public async Task Leave_WhenTheWriteIsRefused_ShouldKeepTheMembershipAndTheIndex()
    {
        var (deck, presenter, leaver) = await PresenterAndSecondAsync();
        await leaver.JoinAsync(deck, "k-2", "audience");
        Store.RefuseStateWrites();

        await Should.ThrowAsync<HubException>(() => leaver.LeaveAsync(deck));
        Store.RefuseStateWrites(false);
        var moved = await presenter.UpdateAsync(deck, 2, 0);

        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1", "k-2"]);
        await DeliveredAtSeqAsync(leaver, moved.GetProperty("seq").GetInt64());
        (await Registry.LeaveAllAsync(leaver.Connection.ConnectionId!)).ShouldBe([deck]);
    }

    [Test]
    public async Task Leave_WhenTheStoreThrows_ShouldKeepTheMembershipAndTheIndex()
    {
        var (deck, presenter, leaver) = await PresenterAndSecondAsync();
        await leaver.JoinAsync(deck, "k-2", "audience");
        Store.FailStateWrites();

        await Should.ThrowAsync<HubException>(() => leaver.LeaveAsync(deck));
        Store.FailStateWrites(false);
        var moved = await presenter.UpdateAsync(deck, 2, 0);

        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1", "k-2"]);
        await DeliveredAtSeqAsync(leaver, moved.GetProperty("seq").GetInt64());
        (await Registry.LeaveAllAsync(leaver.Connection.ConnectionId!)).ShouldBe([deck]);
    }

    // (a) The join was persisted, its group add failed, and the rollback write is refused: the durable join stays, so the
    // connection must stay indexed for its disconnect to find it. Undoing the index first would leave an entry nobody removes.
    [Test]
    public async Task Join_WhenTheGroupAddFailsAndTheRollbackIsRefused_ShouldKeepTheJoinFindableByTheDisconnect()
    {
        var (deck, _, joiner) = await PresenterAndSecondAsync();
        var joinerId = joiner.Connection.ConnectionId!;
        Groups.FailGroupAdds(whenFailing: () => Store.RefuseStateWrites());

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.RefuseStateWrites(false);
        Groups.FailGroupAdds(false);

        (await Registry.RoleOfAsync(deck, joinerId)).ShouldBe(PresentationRole.Audience);
        (await Registry.LeaveAllAsync(joinerId)).ShouldBe([deck]);
        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        (await Registry.RoleOfAsync(deck, joinerId)).ShouldBeNull();
    }

    // The same failure with a rollback that works: nothing of the joiner is left, index, entry or group.
    [Test]
    public async Task Join_WhenTheGroupAddFails_ShouldRollBackTheJoin()
    {
        var (deck, presenter, joiner) = await PresenterAndSecondAsync();
        var joinerId = joiner.Connection.ConnectionId!;
        Groups.FailGroupAdds();

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Groups.FailGroupAdds(false);

        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        (await Registry.RoleOfAsync(deck, joinerId)).ShouldBeNull();
        await presenter.UpdateAsync(deck, 2, 0);
        await ShouldReceiveNothingBeforeItsOwnJoinAsync(joiner, deck);
    }

    // (b) A reconnect (the same clientId on a new connection) replaces the old connection's entry. When the new connection's group
    // add fails, the old connection must be exactly as it was: still an entry, still in the group, still indexed, and, for a
    // phone holding control, still the holder with the right to drive.
    [Test]
    public async Task Join_WhenAReplacementPhonesGroupAddFailsAfterPersisting_ShouldRestoreTheHolderAndItsDrivingRights()
    {
        var (deck, _, holder) = await PresenterAndSecondAsync();
        var holderId = holder.Connection.ConnectionId!;
        await holder.JoinAsync(deck, "k-phone", "phone");
        (await Registry.ControlAsync(deck)).ClientId.ShouldBe("k-phone");
        var reconnect = await ConnectAsync(TestUser.Sam);
        Groups.FailGroupAdds();

        await Should.ThrowAsync<HubException>(() => reconnect.JoinAsync(deck, "k-phone", "phone"));
        Groups.FailGroupAdds(false);

        (await Registry.ControlAsync(deck)).ClientId.ShouldBe("k-phone");
        (await Registry.RoleAndControlAsync(deck, holderId)).ShouldBe(new RoleAndControl(PresentationRole.Phone, true));
        (await Registry.RoleOfAsync(deck, reconnect.Connection.ConnectionId!)).ShouldBeNull();
        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1", "k-phone"]);
        var moved = await holder.UpdateAsync(deck, 2, 0);
        await DeliveredAtSeqAsync(holder, moved.GetProperty("seq").GetInt64());
        (await Registry.LeaveAllAsync(holderId)).ShouldBe([deck]);
        (await Registry.ControlAsync(deck)).ClientId.ShouldBeNull();
    }

    // The same replacement for a presenter window: the previous connection is the entry, the group member and the index.
    [Test]
    public async Task Join_WhenAReplacementPresentersGroupAddFailsAfterPersisting_ShouldRestoreThePreviousConnection()
    {
        var (deck, presenter, reconnect) = await PresenterAndSecondAsync();
        var presenterId = presenter.Connection.ConnectionId!;
        Groups.FailGroupAdds();

        await Should.ThrowAsync<HubException>(() => reconnect.JoinAsync(deck, "k-1"));
        Groups.FailGroupAdds(false);

        (await Registry.RoleOfAsync(deck, presenterId)).ShouldBe(PresentationRole.Presenter);
        (await Registry.RoleOfAsync(deck, reconnect.Connection.ConnectionId!)).ShouldBeNull();
        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        var moved = await presenter.UpdateAsync(deck, 2, 0);
        await DeliveredAtSeqAsync(presenter, moved.GetProperty("seq").GetInt64());
        (await Registry.LeaveAllAsync(presenterId)).ShouldBe([deck]);
        (await Registry.GetAsync(deck))!.Connected.ShouldBeEmpty();
    }

    // (c) The connection closes while its join is writing. The leave must wait for the join: the join is applied whole (it was
    // accepted before the connection was marked closed), then the leave takes it out. Without the wait the leave finds nothing to
    // remove, the join is refused after it persisted, and observers see a join and a compensating leave for a refused call.
    // LeaveAllAsync runs synchronously up to its wait, so starting it inside the hook has marked the connection closed.
    [Test]
    public async Task Join_WhenTheConnectionClosesWhileTheJoinPersists_ShouldBeAppliedWholeBeforeTheLeaveRuns()
    {
        var (deck, _, joiner) = await PresenterAndSecondAsync();
        var joinerId = joiner.Connection.ConnectionId!;
        Task<IReadOnlyList<string>>? leave = null;
        Store.BeforeNextStateWrite(() => leave = Registry.LeaveAllAsync(joinerId));

        var joined = await Registry.JoinAsync(joinerId, deck, "k-2", PresentationRole.Audience, "Second", PresentationStates.TIME_ZONE, null);
        var left = await leave!.BoundedAsync();

        left.ShouldBe([deck]);
        joined.State.Connected.Select(c => c.ClientId).ShouldBe(["k-1", "k-2"]);
        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        var told = await ToldUpToAsync(deck, joined.State.Seq + 1);
        told[^2].Connected.Select(c => c.ClientId).ShouldBe(["k-1", "k-2"]);
        told[^1].Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
    }

    // The connection closed before its join reached the registry: refused, and nobody is told anything.
    [Test]
    public async Task Join_WhenTheConnectionClosedFirst_ShouldBeRefusedAndNotifyNobody()
    {
        var (deck, presenter, joiner) = await PresenterAndSecondAsync();
        var before = (await Registry.GetAsync(deck))!.Seq;
        await Registry.LeaveAllAsync(joiner.Connection.ConnectionId!);

        var refused = await Should.ThrowAsync<HubException>(() => Registry.JoinAsync(joiner.Connection.ConnectionId!, deck, "k-2", PresentationRole.Audience, "Second", PresentationStates.TIME_ZONE, null));
        var moved = await presenter.UpdateAsync(deck, 2, 0);

        refused.Message.ShouldBe(Presentations.CONNECTION_CLOSED);
        moved.GetProperty("seq").GetInt64().ShouldBe(before + 1);
        var told = await ToldUpToAsync(deck, before + 1);
        told.Where(t => t.Seq > before).Select(t => t.Seq).ShouldBe([before + 1]);
        told.SelectMany(t => t.Connected).Select(c => c.ClientId).ShouldNotContain("k-2");
    }

    // Item 11: present:decks is refreshed BEFORE the state write, and its failure fails the call (LiveUnavailableException) with
    // nothing written, nothing sent and nobody told.
    [Test]
    public async Task Update_WhenTheDeckSetRefreshFails_ShouldFailTheCallAndPersistNothing()
    {
        var (deck, presenter, _) = await PresenterAndSecondAsync();
        var before = (await Registry.GetAsync(deck))!.Seq;
        Store.FailDeckSetRefresh();

        var failure = await Should.ThrowAsync<HubException>(() => presenter.UpdateAsync(deck, 3, 0));
        Store.FailDeckSetRefresh(false);

        failure.Message.ShouldContain("live_unavailable");
        var stored = (await Registry.GetAsync(deck))!;
        (stored.Slide, stored.Seq).ShouldBe((1, before));
        var moved = await presenter.UpdateAsync(deck, 2, 0);
        moved.GetProperty("seq").GetInt64().ShouldBe(before + 1);
        var told = await ToldUpToAsync(deck, before + 1);
        told.Where(t => t.Seq > before).Select(t => (t.Seq, t.Slide)).ShouldBe([(before + 1, 2)]);
    }

    // (e) The write succeeded, then the hub fan-out to the group failed: the call still succeeds, the state stays stored, and
    // the observers are told. Only the fan-out is logged.
    [Test]
    public async Task Update_WhenTheGroupSendFailsAfterTheWrite_ShouldStillSucceedStoreAndTellTheObservers()
    {
        var (deck, presenter, _) = await PresenterAndSecondAsync();
        Groups.FailStateSends();

        var moved = await presenter.UpdateAsync(deck, 3, 0);
        Groups.FailStateSends(false);

        var seq = moved.GetProperty("seq").GetInt64();
        var told = await ToldUpToAsync(deck, seq);
        told[^1].Slide.ShouldBe(3);
        (await Registry.GetAsync(deck))!.Slide.ShouldBe(3);
    }

    // Every state the observers were told for the deck, up to the first one at or past seq (they are called in order).
    private async Task<IReadOnlyList<PresentationState>> ToldUpToAsync(string deck, long seq)
    {
        var told = new List<PresentationState>();
        PresentationState state;
        do
        {
            state = await _observer.NextAsync(deck);
            told.Add(state);
        }
        while (state.Seq < seq);
        return told;
    }

    // The joiner now joins for real. That join's broadcast is the first state it may receive: a state sent to it earlier by the
    // failed attempt (it was left in the group) would arrive ahead of it. Group sends happen under the deck's lock, so they are ordered.
    private static async Task ShouldReceiveNothingBeforeItsOwnJoinAsync(PresentationStates joiner, string deck)
    {
        var joined = (await joiner.JoinAsync(deck, "k-marker", "audience")).GetProperty("state");
        var first = await joiner.NextAsync();
        first.GetProperty("seq").GetInt64().ShouldBe(joined.GetProperty("seq").GetInt64());
    }

    private static async Task DeliveredAtSeqAsync(PresentationStates connection, long seq)
    {
        var state = await connection.NextAsync();
        while (state.GetProperty("seq").GetInt64() < seq)
        {
            state = await connection.NextAsync();
        }
    }

    private async Task<(string Deck, PresentationStates Presenter, PresentationStates Second)> PresenterAndSecondAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        var presenter = await ConnectAsync(TestUser.Sam);
        var second = await ConnectAsync(TestUser.Sam);
        await presenter.JoinAsync(deck, "k-1");
        return (deck, presenter, second);
    }

    private async Task<PresentationStates> ConnectAsync(TestUser user)
    {
        var connection = await PresentationStates.ConnectAsync(Factory, user);
        _connections.Add(connection);
        return connection;
    }
}
