using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The audience roster as two pods use it (C9): hosts A and B share one database and one Redis, so a guest who joins on either
// is on the same roster. Always on Postgres and Redis (TwoInstances), whatever tier the run is on. Sam owns the deck and goes
// live on A; the clock is fake, so the joined-count throttle steps with it.
[TestFixture]
[CancelAfter(120000)]
public class RosterAcrossInstancesTests
{
    private static readonly LivePodsTiming BEATS = new(TimeSpan.FromMilliseconds(600), TimeSpan.FromMilliseconds(150));

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public async Task Count_WhenGuestsJoinOnBothInstances_ShouldCountEachGuestOnce()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);

        await JoinAsync(pods.A, deck, session, "guest-1", "a-1");
        await JoinAsync(pods.A, deck, session, "guest-2", "a-2");
        await JoinAsync(pods.B, deck, session, "guest-3", "b-3");

        (await RosterOf(pods.A).CountAsync(session)).ShouldBe(3);
        (await RosterOf(pods.B).CountAsync(session)).ShouldBe(3);
        (await RosterOf(pods.B).JoinedAsync(session)).ShouldBe(3);
    }

    [Test]
    public async Task Count_WhenOneGuestHasTabsOnBothInstances_ShouldCountThemOnce()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await JoinAsync(pods.A, deck, session, "guest-1", "a-1");
        await JoinAsync(pods.B, deck, session, "guest-1", "b-1");

        (await RosterOf(pods.A).CountAsync(session)).ShouldBe(1);

        // The tab on A closes: the guest is still connected through B.
        await RosterOf(pods.A).LeaveAsync("a-1");
        (await RosterOf(pods.B).CountAsync(session)).ShouldBe(1);

        await RosterOf(pods.B).LeaveAsync("b-1");
        (await RosterOf(pods.A).CountAsync(session)).ShouldBe(0);
        (await RosterOf(pods.A).JoinedAsync(session)).ShouldBe(1);
    }

    // The same guest's last two tabs close on A and B at once: neither leave may see the other's tab as still there, and
    // neither may leave a connection behind.
    [Test]
    public async Task Count_WhenTheLastTwoTabsOfAGuestCloseAtOnce_ShouldLeaveNobody()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await JoinAsync(pods.A, deck, session, "guest-1", "a-1");
        await JoinAsync(pods.B, deck, session, "guest-1", "b-1");

        await Task.WhenAll(Task.Run(() => RosterOf(pods.A).LeaveAsync("a-1")), Task.Run(() => RosterOf(pods.B).LeaveAsync("b-1")));

        (await RosterOf(pods.A).CountAsync(session)).ShouldBe(0);
        (await RosterOf(pods.A).SeatsAsync(deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task Count_WhenInstanceBStopsBeating_ShouldDropItsGuests()
    {
        await using var pods = await StartAsync(BEATS);
        var (deck, session, _) = await GoLiveAsync(pods);
        await JoinAsync(pods.A, deck, session, "guest-1", "a-1");
        await JoinAsync(pods.B, deck, session, "guest-2", "b-2");
        await JoinAsync(pods.B, deck, session, "guest-1", "b-1");
        (await RosterOf(pods.A).CountAsync(session)).ShouldBe(2);

        await StopBeatingAsync(pods.B);

        await Eventually.HoldsAsync(async () => await RosterOf(pods.A).CountAsync(session) == 1, "B's guests should leave the count once its heartbeat lapses");
        (await RosterOf(pods.A).SeatsAsync(deck)).Select(seat => seat.ConnectionId).ShouldBe(["a-1"]);
        (await RosterOf(pods.A).JoinedAsync(session)).ShouldBe(2, "a guest who joined stays joined");
    }

    // Both hosts take guests at once and the owner, watching on A, ends on the true number once the throttle window passes.
    [Test]
    public async Task JoinedCount_WhenJoinsRaceOnBothInstances_ShouldEndOnTheTrueCount()
    {
        await using var pods = await StartAsync();
        var (deck, session, code) = await GoLiveAsync(pods);
        await using var owner = await HubReceiver.StartAsync(pods.A.Factory, TestUser.Sam);
        await owner.Connection.InvokeAsync("WatchAudience", deck);
        const int perInstance = 25;

        var guests = new List<GuestClient>();
        try
        {
            guests.AddRange(await Task.WhenAll(new[] { pods.A, pods.B }.SelectMany(pod => Enumerable.Range(0, perInstance).Select(_ => Task.Run(async () =>
            {
                var guest = await GuestClient.ConnectAsync(pod.Factory);
                await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
                return guest;
            })))));

            var last = 0;
            using var limit = new CancellationTokenSource(Gate.DefaultLimit);
            while (last != perInstance * 2 && !limit.IsCancellationRequested)
            {
                _clock.Advance(TimeSpan.FromSeconds(1));
                last = await NextCountAsync(owner);
            }

            last.ShouldBe(perInstance * 2);
            (await RosterOf(pods.B).JoinedAsync(session)).ShouldBe(perInstance * 2);
        }
        finally
        {
            foreach (var guest in guests)
            {
                await guest.DisposeAsync();
            }
        }
    }

    [Test]
    public async Task Seats_WhenAGuestChoosesALanguageOnInstanceB_ShouldBeSeenOnInstanceA()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await JoinAsync(pods.B, deck, session, "guest-1", "b-1");

        await RosterOf(pods.B).ChooseAsync("b-1", "th");
        // A publishes the audience feed and regroups: it places a guest who is on B.
        var before = await RosterOf(pods.A).PlaceAsync("b-1", "th");

        before.ShouldBe(new AudienceSeat("b-1", "th", null));
        (await RosterOf(pods.A).DeckOfAsync("b-1")).ShouldBe(deck);
        (await RosterOf(pods.A).SeatsAsync(deck)).ShouldBe([new AudienceSeat("b-1", "th", "th")]);
        (await RosterOf(pods.B).SeatsAsync(deck)).ShouldBe([new AudienceSeat("b-1", "th", "th")]);
    }

    private static IAudienceRoster RosterOf(TwoInstances.Instance pod) => pod.Services.GetRequiredService<IAudienceRoster>();

    private static Task JoinAsync(TwoInstances.Instance pod, string deck, string session, string guest, string connection)
        => RosterOf(pod).JoinAsync(deck, session, guest, connection);

    private static async Task<int> NextCountAsync(HubReceiver owner)
    {
        while (true)
        {
            var next = await owner.NextAudienceAsync();
            if (next.GetProperty("type").GetString() == "joinedCount")
            {
                return next.GetProperty("count").GetInt32();
            }
        }
    }

    // B's pod stops beating while the process lives on: its host is stopped, so the heartbeat ends and nothing is released.
    private static Task StopBeatingAsync(TwoInstances.Instance pod)
        => pod.Services.GetServices<IHostedService>().OfType<RedisLiveStateStarter>().Single().StopAsync(CancellationToken.None);

    private static async Task<(string Deck, string Session, string Code)> GoLiveAsync(TwoInstances pods)
    {
        using var owner = pods.A.ClientFor(TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(owner);
        var response = await owner.PostAsync($"/api/decks/{deck}/live", null);
        response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
        var live = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        return (deck, live.GetProperty("sessionId").GetString()!, live.GetProperty("code").GetString()!);
    }

    private Task<TwoInstances> StartAsync(LivePodsTiming? beats = null)
        => TwoInstances.StartAsync(_clock, configureServices: services => services.AddSingleton(beats ?? LivePodsTiming.Default));
}
