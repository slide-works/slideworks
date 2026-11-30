using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Presenting;

// Persist first (C5): when the state write is refused or the store throws, a join or leave changes no group and no index, and
// once the write succeeded the move is accepted even if a later step (the present:decks refresh) fails. "Index unchanged" is
// read through LeaveAllAsync, which returns the decks the connection is indexed for; "group unchanged" through delivery.
[TestFixture]
[CancelAfter(30000)]
public class PresentationFailurePathTests : ApiTestFixture
{
    private readonly List<PresentationStates> _connections = [];
    private readonly RecordingObserver _observer = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .Decorate<ILiveStore>((_, inner) => new FaultyLiveStore(inner))
        .AddSingleton<IPresentationObserver>(_observer);

    private FaultyLiveStore Store => (FaultyLiveStore)Factory.Services.GetRequiredService<ILiveStore>();

    private IPresentations Registry => Factory.Services.GetRequiredService<IPresentations>();

    [TearDown]
    public async Task DisconnectAsync()
    {
        Store.RefuseStateWrites(false);
        Store.FailStateWrites(false);
        Store.FailDeckSetRefresh(false);
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task Join_WhenTheWriteIsRefused_ShouldChangeNoMembershipAndNoIndex()
    {
        var (deck, presenter, joiner) = await PresenterAndSecondAsync();
        Store.RefuseStateWrites();

        await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.RefuseStateWrites(false);

        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
        (await Registry.RoleOfAsync(deck, joiner.Connection.ConnectionId!)).ShouldBeNull();
        (await Registry.LeaveAllAsync(joiner.Connection.ConnectionId!)).ShouldBeEmpty();
        (await presenter.UpdateAsync(deck, 2, 0)).GetProperty("slide").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task Join_WhenTheStoreThrows_ShouldChangeNoMembershipAndNoIndex()
    {
        var (deck, _, joiner) = await PresenterAndSecondAsync();
        Store.FailStateWrites();

        var failure = await Should.ThrowAsync<HubException>(() => joiner.JoinAsync(deck, "k-2", "audience"));
        Store.FailStateWrites(false);

        failure.Message.ShouldContain("live_unavailable");
        (await Registry.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-1"]);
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

    // The write succeeded, then the present:decks refresh threw: the move stands, the caller gets it, and the observers see it.
    [Test]
    public async Task Update_WhenALaterStepFailsAfterTheWrite_ShouldStillTellTheObservers()
    {
        var (deck, presenter, _) = await PresenterAndSecondAsync();
        Store.FailDeckSetRefresh();

        var moved = await presenter.UpdateAsync(deck, 3, 0);
        Store.FailDeckSetRefresh(false);

        var seq = moved.GetProperty("seq").GetInt64();
        PresentationState told;
        do
        {
            told = await _observer.NextAsync(deck);
        }
        while (told.Seq < seq);
        told.Seq.ShouldBe(seq);
        told.Slide.ShouldBe(3);
        (await Registry.GetAsync(deck))!.Slide.ShouldBe(3);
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
