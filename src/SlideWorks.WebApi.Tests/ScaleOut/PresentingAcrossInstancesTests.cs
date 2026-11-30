using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// One presentation as two pods serve it: hosts A and B on one database and one Redis prefix (TwoInstances, always Postgres and
// Redis). The presenter, the phone remote and a second screen sit on either pod and see and drive one state.
[TestFixture]
[CancelAfter(120000)]
public class PresentingAcrossInstancesTests
{
    private static readonly LivePodsTiming SHORT_BEATS = new(TimeSpan.FromSeconds(1), TimeSpan.FromMilliseconds(300));

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    private readonly List<IAsyncDisposable> _open = [];

    [TearDown]
    public async Task CloseAsync()
    {
        foreach (var open in _open)
        {
            await open.DisposeAsync();
        }
        _open.Clear();
    }

    [Test]
    public async Task Update_WhenPhoneOnInstanceBMovesTheSlide_ShouldReachPresenterOnInstanceA()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var deck = await DeckAsync(pods);
        var presenter = await ConnectAsync(pods.A);
        var phone = await ConnectAsync(pods.B);
        await presenter.JoinAsync(deck, "k-presenter");
        await phone.JoinAsync(deck, "k-phone", role: "phone");

        await phone.UpdateAsync(deck, slide: 2, step: 1);

        var seen = await NextStateWhereAsync(presenter, s => s.GetProperty("slide").GetInt32() == 2);
        seen.GetProperty("step").GetInt32().ShouldBe(1);
        PresentationStates.ClientIds(seen).ShouldBe(["k-presenter", "k-phone"]);
    }

    // One seq each: a phone's update on B racing the presenter's on A loses nothing, and no seq repeats. Both calls are made to
    // overlap on purpose (OverlapGate): without lock present:<deck id> both would read the same version and one write would be
    // refused (or one update lost).
    [Test]
    public async Task Update_WhenBothInstancesUpdateAtOnce_ShouldGiveEveryChangeItsOwnSeq()
    {
        var gate = new OverlapGate();
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services
            .Decorate<ILiveStore>((sp, inner) => new OverlapLiveStore(inner, gate, () => sp.GetRequiredService<ILivePods>().Id))
            .Decorate<ILiveLocks>((sp, inner) => new OverlapLiveLocks(inner, gate, () => sp.GetRequiredService<ILivePods>().Id)));
        var deck = await DeckAsync(pods);
        var onA = await ConnectAsync(pods.A);
        var onB = await ConnectAsync(pods.B);
        await onA.JoinAsync(deck, "k-a");
        await onB.JoinAsync(deck, "k-b");
        var registryA = pods.A.Services.GetRequiredService<IPresentations>();
        var registryB = pods.B.Services.GetRequiredService<IPresentations>();
        gate.Arm(deck);

        var states = await Task.WhenAll(
            Task.Run(() => registryA.UpdateAsync(onA.Connection.ConnectionId!, deck, new PresentationUpdate(2, 0, false, false))),
            Task.Run(() => registryB.UpdateAsync(onB.Connection.ConnectionId!, deck, new PresentationUpdate(3, 0, false, false))));

        states.Select(s => s.Seq).Distinct().Count().ShouldBe(2);
        (await registryA.GetAsync(deck))!.Seq.ShouldBe(2 + 2);
    }

    [Test]
    public async Task TakeControl_WhenTakenOnInstanceB_ShouldMoveControlOnInstanceA()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var deck = await DeckAsync(pods);
        var holder = await ConnectAsync(pods.A);
        var taker = await ConnectAsync(pods.B);
        var control = new List<JsonElement>();
        holder.Connection.On<JsonElement>(DeckHub.PRESENTATION_CONTROL_METHOD, control.Add);
        await holder.JoinAsync(deck, "k-holder", role: "phone");
        await taker.JoinAsync(deck, "k-taker", role: "phone");

        await taker.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        await Eventually.HoldsAsync(() => Task.FromResult(control.Any(c => c.GetProperty("clientId").GetString() == "k-taker")), "A is told B took control");
        (await pods.A.Services.GetRequiredService<IPresentations>().ControlAsync(deck)).ClientId.ShouldBe("k-taker");
        var refused = await Should.ThrowAsync<HubException>(() => holder.UpdateAsync(deck, 2, 0));
        refused.Message.ShouldContain(DeckHub.NOT_IN_CONTROL);
    }

    [Test]
    public async Task Start_WhenBothInstancesStartTheSameDeckAtOnce_ShouldShareOneEpoch()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var deck = await DeckAsync(pods);

        var started = await Task.WhenAll(
            Task.Run(() => pods.A.Services.GetRequiredService<IPresentations>().StartAsync(deck)),
            Task.Run(() => pods.B.Services.GetRequiredService<IPresentations>().StartAsync(deck)));

        started[0].Epoch.ShouldBe(started[1].Epoch);
        (await pods.B.Services.GetRequiredService<IPresentations>().GetAsync(deck))!.Epoch.ShouldBe(started[0].Epoch);
    }

    // Instance A started the timer (monotonic on A), instance B reads it by the wall clock: both show the time that passed.
    [Test]
    public async Task Timer_WhenStartedOnInstanceAAndReadOnInstanceB_ShouldShowTheSameElapsedTime()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var deck = await DeckAsync(pods);
        var presenter = await ConnectAsync(pods.A);
        await presenter.JoinAsync(deck, "k-presenter");
        await presenter.UpdateAsync(deck, slide: 2, step: 0);

        _clock.Advance(TimeSpan.FromSeconds(30));

        var onA = (await pods.A.Services.GetRequiredService<IPresentations>().GetAsync(deck))!.Timer;
        var onB = (await pods.B.Services.GetRequiredService<IPresentations>().GetAsync(deck))!.Timer;
        (onB.State, onB.ElapsedMs).ShouldBe((TimerState.Running, 30000L));
        onB.ShouldBe(onA);
    }

    [Test]
    public async Task Entries_WhenInstanceAStopsBeating_ShouldDropItsConnectionsAndControl()
    {
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.AddSingleton(SHORT_BEATS));
        var deck = await DeckAsync(pods);
        var presenterOnA = await ConnectAsync(pods.A);
        var holderOnA = await ConnectAsync(pods.A);
        var phoneOnB = await ConnectAsync(pods.B);
        await presenterOnA.JoinAsync(deck, "k-a-presenter");
        await holderOnA.JoinAsync(deck, "k-a-phone", role: "phone");
        await phoneOnB.JoinAsync(deck, "k-b-phone", role: "phone");
        var onB = pods.B.Services.GetRequiredService<IPresentations>();
        (await onB.ControlAsync(deck)).ClientId.ShouldBe("k-a-phone");

        await ((IHostedService)pods.A.Services.GetRequiredService<ILivePods>()).StopAsync(CancellationToken.None);

        await Eventually.HoldsAsync(async () => (await onB.GetAsync(deck))!.Connected.Count == 1, "A's entries drop once its heartbeat lapses");
        (await onB.GetAsync(deck))!.Connected.Select(c => c.ClientId).ShouldBe(["k-b-phone"]);
        (await onB.ControlAsync(deck)).ClientId.ShouldBeNull();
        (await onB.RoleOfAsync(deck, holderOnA.Connection.ConnectionId!)).ShouldBeNull();
    }

    // The dead pod's cleanup is an accepted change: the holder's pod dies, and the next locked call on B drops its entries, raises
    // seq once for the cleanup and tells B's clients that control is released.
    [Test]
    public async Task Entries_WhenTheControlHoldersPodDies_ShouldTellClientsOnInstanceBThatControlIsReleased()
    {
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.AddSingleton(SHORT_BEATS));
        var deck = await DeckAsync(pods);
        var holderOnA = await ConnectAsync(pods.A);
        var presenterOnB = await ConnectAsync(pods.B);
        var control = new List<JsonElement>();
        presenterOnB.Connection.On<JsonElement>(DeckHub.PRESENTATION_CONTROL_METHOD, control.Add);
        await holderOnA.JoinAsync(deck, "k-a-phone", role: "phone");
        await presenterOnB.JoinAsync(deck, "k-b-presenter");
        var onB = pods.B.Services.GetRequiredService<IPresentations>();
        (await onB.ControlAsync(deck)).ClientId.ShouldBe("k-a-phone");
        var before = (await onB.GetAsync(deck))!.Seq;
        await ((IHostedService)pods.A.Services.GetRequiredService<ILivePods>()).StopAsync(CancellationToken.None);
        await Eventually.HoldsAsync(async () => (await onB.GetAsync(deck))!.Connected.Count == 1, "A's entries drop once its heartbeat lapses");

        var updated = await presenterOnB.UpdateAsync(deck, slide: 2, step: 0);

        await Eventually.HoldsAsync(() => Task.FromResult(control.Any(c => c.GetProperty("clientId").ValueKind == JsonValueKind.Null)), "B is told control was released");
        updated.GetProperty("seq").GetInt64().ShouldBe(before + 2);
        var cleanup = await NextStateWhereAsync(presenterOnB, s => s.GetProperty("seq").GetInt64() == before + 1);
        PresentationStates.ClientIds(cleanup).ShouldBe(["k-b-presenter"]);
    }

    [Test]
    public async Task DeviceSessionEnded_WhenEndedOnInstanceA_ShouldAbortItsSocketOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var (session, secret) = await new DeviceSessionRowSeed(pods.A.Services).CreateAsync(TestUser.Sam);
        var phone = await HubReceiver.StartAsync(pods.B.Factory, new HubReceiverOptions { Bearer = secret });
        _open.Add(phone);
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        phone.Connection.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        // The handshake can finish before OnConnectedAsync has registered the connection; a hub call is served after it, so once
        // this returns the connection is registered and only the signal can drop it (not AddAsync's re-read of the session).
        await phone.Connection.InvokeAsync("LeavePresentation", "deck_none");
        phone.Connection.State.ShouldBe(HubConnectionState.Connected);

        await using (var scope = pods.A.Services.CreateAsyncScope())
        {
            (await scope.ServiceProvider.GetRequiredService<IDeviceSessions>().EndAsync(session.Id, DeviceSessionEndReason.WebSignOut)).ShouldBeTrue();
        }

        await closed.Task.BoundedAsync();
        phone.Connection.State.ShouldBe(HubConnectionState.Disconnected);
    }

    private static async Task<string> DeckAsync(TwoInstances pods)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        return await PresentingSeed.CreateDeckAsync(agent);
    }

    private async Task<PresentationStates> ConnectAsync(TwoInstances.Instance instance)
    {
        var connection = await PresentationStates.ConnectAsync(instance.Factory, TestUser.Sam);
        _open.Add(connection);
        return connection;
    }

    // The first state this connection receives that satisfies the check (the ones before it are skipped); NextAsync bounds each wait.
    private static async Task<JsonElement> NextStateWhereAsync(PresentationStates connection, Func<JsonElement, bool> check)
    {
        while (true)
        {
            var state = await connection.NextAsync();
            if (check(state))
            {
                return state;
            }
        }
    }
}
