using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Qa.Contracts;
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

    // The same guest joins on A and B at the same moment, and each pod has read "no row yet" before either inserts: the second
    // insert meets PK_AudienceJoins, reads again and finds the row, so both joins succeed and the guest has one row.
    [Test]
    public async Task Join_WhenTheSameGuestJoinsOnBothInstancesAtOnce_ShouldWriteOneRowAndFailNeither()
    {
        var barrier = new JoinRowBarrier();
        await using var pods = await StartAsync(extra: services => services.ConfigureAppDbContext(options => options.AddInterceptors(barrier)));
        var (deck, session, _) = await GoLiveAsync(pods);

        await Task.WhenAll(Task.Run(() => JoinAsync(pods.A, deck, session, "guest-1", "a-1")), Task.Run(() => JoinAsync(pods.B, deck, session, "guest-1", "b-1")));

        await using var scope = pods.A.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.AudienceJoins.CountAsync(j => j.SessionId == Guid.Parse(session))).ShouldBe(1);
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

    // Both hosts take guests at once, every guest connected before any joins, and the owner, watching on A, ends on the true
    // number and never sees a lower one after it.
    [Test]
    public async Task JoinedCount_WhenJoinsRaceOnBothInstances_ShouldEndOnTheTrueCount()
    {
        await using var pods = await StartAsync();
        var (deck, session, code) = await GoLiveAsync(pods);
        await using var owner = await HubReceiver.StartAsync(pods.A.Factory, TestUser.Sam);
        await owner.Connection.InvokeAsync("WatchAudience", deck);
        const int perInstance = 25;
        const int total = perInstance * 2;
        var ready = 0;
        var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        var guests = new List<GuestClient>();
        try
        {
            guests.AddRange(await Task.WhenAll(new[] { pods.A, pods.B }.SelectMany(pod => Enumerable.Range(0, perInstance).Select(_ => Task.Run(async () =>
            {
                var guest = await GuestClient.ConnectAsync(pod.Factory);
                // Every guest is connected before the first one joins, so the joins overlap.
                if (Interlocked.Increment(ref ready) == total)
                {
                    go.SetResult();
                }
                await Bounded.AwaitAsync(go.Task, "The other guests");
                await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
                return guest;
            })))));

            var seen = new List<int>();
            while (seen.LastOrDefault() != total)
            {
                _clock.Advance(TimeSpan.FromSeconds(1));
                seen.Add(await NextCountAsync(owner));
            }
            (await RosterOf(pods.B).JoinedAsync(session)).ShouldBe(total);

            // What each pod sent before its marker has arrived by the time the marker has: none of it is lower than the terminal count.
            var after = await CountsUntilMarkersAsync(owner, pods, deck);
            after.ShouldAllBe(count => count == total, $"counts after the terminal one: {string.Join(",", after)}");
        }
        finally
        {
            foreach (var guest in guests)
            {
                await guest.DisposeAsync();
            }
        }
    }

    // Two pods hear a joined count for the same deck in the same second: one of them sends at once, the other waits for the
    // window and sends the count it reads then.
    [Test]
    public async Task JoinedCount_WhenBothInstancesHearOneInTheSameSecond_ShouldSendOnceAtOnce()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await JoinAsync(pods.A, deck, session, "guest-1", "a-1");
        await JoinAsync(pods.B, deck, session, "guest-2", "b-2");
        await using var owner = await HubReceiver.StartAsync(pods.A.Factory, TestUser.Sam);
        await owner.Connection.InvokeAsync("WatchAudience", deck);
        // Go live's own count took the window; let it pass so both pods start from an open one.
        _clock.Advance(TimeSpan.FromSeconds(2));

        await Task.WhenAll(
            pods.A.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new JoinedCount(deck, 0)),
            pods.B.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new JoinedCount(deck, 0)));

        var immediate = await CountsUntilMarkersAsync(owner, pods, deck);
        immediate.Count(count => count == 2).ShouldBe(1, $"counts sent in the first second: {string.Join(",", immediate)}");
        _clock.Advance(TimeSpan.FromSeconds(1));
        (await NextCountAsync(owner)).ShouldBe(2);
    }

    // The first pod reads its count and is held before it sends; the second pod reads a newer count and sends it. The owner then
    // hears the older count last, so what it hears last is not the answer: the revision is. The count with the highest revision is
    // the latest one, which a client that drops a lower revision (the presenter's live session) ends on.
    [Test]
    public async Task JoinedCount_WhenAnOlderCountIsSentAfterANewerOne_ShouldCarryALowerRevision()
    {
        var gate = new Gate();
        await using var pods = await StartAsync(extra: services =>
            services.Decorate<IAudienceRoster>((_, inner) => new GatedJoinedRoster(inner, gate)));
        var (deck, session, _) = await GoLiveAsync(pods);
        await using var owner = await HubReceiver.StartAsync(pods.A.Factory, TestUser.Sam);
        await owner.Connection.InvokeAsync("WatchAudience", deck);
        await JoinAsync(pods.A, deck, session, "guest-1", "a-1");
        // Go live's own count took the window; let it pass so a pod can send at once.
        _clock.Advance(TimeSpan.FromSeconds(2));
        gate.Arm("joined-read");
        var older = pods.A.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new JoinedCount(deck, 0));
        await gate.EnteredAsync();

        await JoinAsync(pods.B, deck, session, "guest-2", "b-2");
        _clock.Advance(TimeSpan.FromSeconds(1));
        await pods.B.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new JoinedCount(deck, 0));
        // Go live's own count may still be on its way (or be missed, if it went before the owner watched): skip it.
        var first = await NextJoinedAsync(owner);
        while (first.Count != 2)
        {
            first = await NextJoinedAsync(owner);
        }
        gate.Release();
        await older;
        var second = await NextJoinedAsync(owner);

        (first.Count, second.Count).ShouldBe((2, 1), "the newer count arrives first and the older one last");
        second.Revision.ShouldBeLessThan(first.Revision);
    }

    [Test]
    public async Task Seats_WhenAGuestChoosesALanguageOnInstanceB_ShouldBeSeenOnInstanceA()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await JoinAsync(pods.B, deck, session, "guest-1", "b-1");

        await RosterOf(pods.B).ChooseAsync("b-1", "th");
        // A publishes the audience feed and regroups: it places a guest who is on B.
        var before = await RosterOf(pods.A).PlaceAsync("b-1", "th", deck);

        before.ShouldBe(new AudienceSeat("b-1", "th", null));
        (await RosterOf(pods.A).DeckOfAsync("b-1")).ShouldBe(deck);
        (await RosterOf(pods.A).SeatsAsync(deck)).ShouldBe([new AudienceSeat("b-1", "th", "th")]);
        (await RosterOf(pods.B).SeatsAsync(deck)).ShouldBe([new AudienceSeat("b-1", "th", "th")]);
    }

    [Test]
    public async Task SetListening_WhenGuestsOnTwoPods_ShouldCountBoth()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await SeatAsync(pods.A, deck, session, "guest-1", "a-1", "th");
        await SeatAsync(pods.B, deck, session, "guest-2", "b-2", "th");
        await SeatAsync(pods.B, deck, session, "guest-3", "b-3", "th");

        await RosterOf(pods.A).ListenAsync("a-1", true);
        await RosterOf(pods.B).ListenAsync("b-2", true);

        (await RosterOf(pods.A).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 3, 2)]);
        (await RosterOf(pods.B).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 3, 2)]);
    }

    [Test]
    public async Task SetListening_WhenSameGuestOnTwoPods_ShouldCountOnce()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await SeatAsync(pods.A, deck, session, "guest-1", "a-1", "th");
        await SeatAsync(pods.B, deck, session, "guest-1", "b-1", "th");

        await RosterOf(pods.A).ListenAsync("a-1", true);
        await RosterOf(pods.B).ListenAsync("b-1", true);

        (await RosterOf(pods.A).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 1)]);
    }

    // The guest's connection on A closes and it reconnects to B, which listens again: the one guest is counted once all along,
    // and never as two while both connections overlap.
    [Test]
    public async Task SetListening_WhenGuestReconnectsToAnotherPod_ShouldCountOnceThroughout()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await SeatAsync(pods.A, deck, session, "guest-1", "a-1", "th");
        await RosterOf(pods.A).ListenAsync("a-1", true);
        (await RosterOf(pods.B).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 1)]);

        await SeatAsync(pods.B, deck, session, "guest-1", "b-1", "th");
        await RosterOf(pods.B).ListenAsync("b-1", true);
        (await RosterOf(pods.A).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 1)]);

        await RosterOf(pods.A).LeaveAsync("a-1");
        (await RosterOf(pods.B).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 1)]);
    }

    // A listen on one pod races a language switch on the other: the seat is a compare-and-set, so neither write is lost.
    [Test]
    public async Task SetListening_WhenRacingALanguageSwitchOnAnotherPod_ShouldKeepBoth()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await SeatAsync(pods.A, deck, session, "guest-1", "a-1", "th");

        await Task.WhenAll(
            Task.Run(() => RosterOf(pods.A).ListenAsync("a-1", true)),
            Task.Run(async () =>
            {
                await RosterOf(pods.B).ChooseAsync("a-1", "ja");
                await RosterOf(pods.B).PlaceAsync("a-1", "ja", deck);
            }));

        (await RosterOf(pods.A).ReadingAsync(deck)).ShouldBe([new ReadingInCount("ja", 1, 1)]);
    }

    // A connection that joins again starts with listening off, and a seat of an earlier session is not carried into the next:
    // listening stays on the seat across End and reopen only because the connection never left.
    [Test]
    public async Task SetListening_WhenSessionEndsAndReopens_ShouldNotCountWhileClosedAndClearOnRejoin()
    {
        await using var pods = await StartAsync();
        var (deck, session, _) = await GoLiveAsync(pods);
        await SeatAsync(pods.A, deck, session, "guest-1", "a-1", "th");
        await RosterOf(pods.A).ListenAsync("a-1", true);

        await RosterOf(pods.A).ClosedAsync(deck, session);
        (await RosterOf(pods.B).ReadingAsync(deck)).ShouldBeEmpty();
        await RosterOf(pods.A).OpenedAsync(deck, "session-2");
        (await RosterOf(pods.B).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 1)]);

        await RosterOf(pods.B).JoinAsync(deck, "session-2", "guest-1", "a-1");
        await RosterOf(pods.B).PlaceAsync("a-1", "th", deck);
        (await RosterOf(pods.A).ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 0)]);
    }

    private static async Task SeatAsync(TwoInstances.Instance pod, string deck, string session, string guest, string connection, string language)
    {
        await JoinAsync(pod, deck, session, guest, connection);
        await RosterOf(pod).PlaceAsync(connection, language, deck);
    }

    private static IAudienceRoster RosterOf(TwoInstances.Instance pod) => pod.Services.GetRequiredService<IAudienceRoster>();

    private static Task JoinAsync(TwoInstances.Instance pod, string deck, string session, string guest, string connection)
        => RosterOf(pod).JoinAsync(deck, session, guest, connection);

    private static async Task<(int Count, long Revision)> NextJoinedAsync(HubReceiver owner)
    {
        while (true)
        {
            var next = await owner.NextAudienceAsync();
            if (next.GetProperty("type").GetString() == "joinedCount")
            {
                return (next.GetProperty("count").GetInt32(), next.GetProperty("revision").GetInt64());
            }
        }
    }

    // The next joined count the owner hears.
    private static async Task<int> NextCountAsync(HubReceiver owner)
    {
        while (true)
        {
            // NextAudienceAsync gives up after 10 seconds, so a missing count fails the test.
            var next = await owner.NextAudienceAsync();
            if (next.GetProperty("type").GetString() == "joinedCount")
            {
                return next.GetProperty("count").GetInt32();
            }
        }
    }

    // Every pod sends a marker behind what it has queued, and a pod's sends reach the owner in order, so once both markers have
    // arrived everything either pod sent before them has too. Returns the joined counts that came before the markers.
    private static async Task<List<int>> CountsUntilMarkersAsync(HubReceiver owner, TwoInstances pods, string deck)
    {
        await Task.WhenAll(new[] { pods.A, pods.B }.Select((pod, index) => pod.Services.GetRequiredService<IAudienceEvents>()
            .PublishAsync(new ReactionsBurst(deck, index + 1, new ReactionCounts(1, 0, 0, 0, 0)))));
        var counts = new List<int>();
        var markers = new HashSet<int>();
        while (markers.Count < 2)
        {
            var next = await owner.NextAudienceAsync();
            switch (next.GetProperty("type").GetString())
            {
                case "joinedCount":
                    counts.Add(next.GetProperty("count").GetInt32());
                    break;
                case "reactions":
                    markers.Add(next.GetProperty("slide").GetInt32());
                    break;
            }
        }
        return counts;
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

    private Task<TwoInstances> StartAsync(LivePodsTiming? beats = null, Action<IServiceCollection>? extra = null)
        => TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            services.AddSingleton(beats ?? LivePodsTiming.Default);
            extra?.Invoke(services);
        });
}
