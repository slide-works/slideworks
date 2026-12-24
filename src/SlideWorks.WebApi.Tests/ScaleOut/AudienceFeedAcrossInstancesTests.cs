using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The audience feed as two pods use it: A and B share the database and the live state, and guests are on either. The
// presenter's position is a SettablePresentations per host (SW-1186's Redis-held presentations are not here yet); a test plays
// the registry's part by setting the state on the hosts that should see it and telling one host's observers. So a state that
// only A's seam holds can reach B's guests through the shared cache alone. Sam owns the deck and goes live on A.
[TestFixture]
[CancelAfter(120000)]
public class AudienceFeedAcrossInstancesTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public async Task Join_WhenPresenterMovedOnInstanceA_ShouldServeTheNewSlideOnInstanceB()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        // B composes and caches slide 1 for its guests first.
        var before = await World.JoinStateAsync(world.Pods.B, code);

        // Only A's seam learns of slide 2, and B's cannot compose at all: only A's cached state can answer B's join.
        await world.MoveAsync(world.Pods.A, deck, slide: 2, onlyOnThatPod: true);
        World.PresentationsOf(world.Pods.B).AfterNextGet(_ => throw new InvalidOperationException("B composed instead of reading the shared cache"));
        var after = await World.JoinStateAsync(world.Pods.B, code);

        before.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(1);
        after.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(2);
        after.GetProperty("seq").GetInt64().ShouldBeGreaterThan(before.GetProperty("seq").GetInt64());
    }

    [Test]
    public async Task Publish_WhenBothInstancesPublishOneDeck_ShouldReachGuestsInSeqOrder()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        await using var onA = await GuestClient.ConnectAsync(world.Pods.A.Factory);
        await using var onB = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await onA.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await onB.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        const int EACH = 8;

        await Task.WhenAll(Enumerable.Range(0, EACH * 2).Select(i => Task.Run(
            () => world.MoveAsync(i % 2 == 0 ? world.Pods.A : world.Pods.B, deck, slide: 1 + i % 3, step: i % 2))));

        foreach (var guest in new[] { onA, onB })
        {
            var seqs = new List<long>();
            JsonElement last = default;
            for (var i = 0; i < EACH * 2; i++)
            {
                last = await guest.NextAudienceAsync();
                seqs.Add(last.GetProperty("seq").GetInt64());
            }
            seqs.ShouldBe([.. seqs.Order()]);
            seqs.Distinct().Count().ShouldBe(seqs.Count);
            // The last publish read the registry after every move had landed.
            var final = (await World.PresentationsOf(world.Pods.A).GetAsync(deck))!;
            last.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(final.Slide);
        }
    }

    [Test]
    public async Task Publish_WhenOnePodsHubSendIsHeld_ShouldKeepTheOtherPodsStateBehindIt()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        await using var onB = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await onB.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        var gate = world.Pods.A.Services.GetRequiredService<GatedAudienceEvents>();
        var held = gate.ArmAsync();
        var watchA = world.Pods.A.Services.GetRequiredService<LockWatch>();
        _ = watchA.ArmAsync("feed:");

        // A publishes slide 2 and its hub send stops at the gate, still holding the deck's lease.
        var fromA = world.MoveAsync(world.Pods.A, deck, slide: 2);
        await WithinLimitAsync(held);
        watchA.WasReleased.ShouldBeFalse("A's lease is held through its hub send");
        // B publishes slide 3 behind it, and the guest must see A's state first.
        var queued = world.Pods.B.Services.GetRequiredService<LockWatch>().ArmAsync("feed:");
        var fromB = world.MoveAsync(world.Pods.B, deck, slide: 3);
        // B is at the deck's lock while A still holds it: queued behind A's send, with nothing slept on.
        await WithinLimitAsync(queued);
        fromB.IsCompleted.ShouldBeFalse("B's publish cannot finish while A holds the lease");
        gate.Release();
        await WithinLimitAsync(Task.WhenAll(fromA, fromB));

        var first = await onB.NextAudienceAsync();
        var second = await onB.NextAudienceAsync();
        first.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(2, "A's state goes first");
        second.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(3);
        second.GetProperty("seq").GetInt64().ShouldBeGreaterThan(first.GetProperty("seq").GetInt64());
    }

    [Test]
    public async Task Ended_WhenEndedOnInstanceA_ShouldBeTheLastMessageOnInstanceB()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        await using var guest = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        using var sam = world.Pods.A.ClientFor(TestUser.Sam);

        var moves = Task.WhenAll(Enumerable.Range(0, 6).Select(i => Task.Run(() => world.MoveAsync(world.Pods.B, deck, slide: 1 + i % 3))));
        var ended = Task.Run(() => sam.DeleteAsync($"/api/decks/{deck}/live"));
        await moves;
        (await ended).EnsureSuccessStatusCode();
        // A second audienceEnded after everything has settled marks the end of what could have been in flight.
        await world.Pods.A.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(deck));
        var types = new List<string>();
        while (types.Count(t => t == "audienceEnded") < 2)
        {
            types.Add((await guest.NextAudienceAsync()).GetProperty("type").GetString()!);
        }

        types.Count(t => t == "audienceEnded").ShouldBe(2);
        types.IndexOf("audienceEnded").ShouldBe(types.Count - 2, "everything before the first audienceEnded is a state, nothing between the two");
        types.Take(types.Count - 2).ShouldAllBe(t => t == "audienceState");
    }

    // A's publish is held in its hub send, its lease on feed:<deck> lapses, and B ends the session. The lease cannot stop the
    // send that is already in flight, so A's older state reaches the guest after audienceEnded: the end's seq must be above it
    // for the client to ignore it.
    [Test]
    public async Task Ended_WhenAStalledPublishSendsAfterTheEnd_ShouldCarryASeqAboveTheLateState()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        await using var guest = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        var gate = world.Pods.A.Services.GetRequiredService<GatedAudienceEvents>();
        var held = gate.ArmAsync();
        var fromA = world.MoveAsync(world.Pods.A, deck, slide: 2);
        await WithinLimitAsync(held);

        await ((LapsingLocks)world.Pods.A.Services.GetRequiredService<ILiveLocks>()).LapseAsync($"feed:{deck}");
        using (var sam = world.Pods.B.ClientFor(TestUser.Sam))
        {
            (await sam.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();
        }
        gate.Release();
        await WithinLimitAsync(fromA);

        var first = await guest.NextAudienceAsync();
        var late = await guest.NextAudienceAsync();
        first.GetProperty("type").GetString().ShouldBe("audienceEnded");
        late.GetProperty("type").GetString().ShouldBe("audienceState", "A's stalled send lands after the end");
        first.GetProperty("seq").GetInt64().ShouldBeGreaterThan(late.GetProperty("seq").GetInt64());
    }

    // A seat on the roster whose connection no pod owns (it just disconnected). On the Redis backplane a group add for it waits
    // about 30 s for an ack, and the regroup does that under feed:<deck>, so every publish for the deck would wait behind it.
    // Here the add is held by a gated group manager and the stepped clock decides when GroupPlacement's limit is up, so a feed
    // that stops going through GroupPlacement waits on the held add and the test fails.
    [Test]
    [NeedsRedis]
    public async Task Publish_WhenASeatsConnectionIsGone_ShouldNotStallBeyondTheGroupChangeLimit()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        await using var guest = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        var groups = (FaultyGroups)world.Pods.A.Services.GetRequiredService<HubLifetimeManager<DeckHub>>();
        var addCalled = groups.HoldAddsFor("ghost-connection");
        try
        {
            var roster = world.Pods.A.Services.GetRequiredService<IAudienceRoster>();
            await roster.JoinAsync(deck, null, "ghost-guest", "ghost-connection");

            var moving = world.MoveAsync(world.Pods.A, deck, slide: 2);
            await Bounded.AwaitAsync(addCalled, "the ghost seat's group add to be reached");
            moving.IsCompleted.ShouldBeFalse("the add is still inside the limit");
            _clock.Advance(world.Pods.A.Services.GetRequiredService<AudienceFeedOptions>().GroupChangeLimit);

            await Bounded.AwaitAsync(moving, "the move to publish past the dead seat's group add", TimeSpan.FromSeconds(10));
            (await guest.NextAudienceAsync()).GetProperty("current").GetProperty("index").GetInt32().ShouldBe(2);
        }
        finally
        {
            groups.ReleaseHeldAdds();
        }
    }

    [Test]
    public async Task DeckEdit_WhenEditedOnInstanceA_ShouldRepublishOnce()
    {
        await using var world = await World.StartAsync(_clock);
        var (deck, code) = await world.GoLiveAsync();
        await using var guest = await GuestClient.ConnectAsync(world.Pods.B.Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);

        await using (var agent = await McpTestClient.ConnectAsAsync(world.Pods.A.Factory, TestUser.Sam))
        {
            await Decks.DeckSeed.AddQuoteAsync(agent, deck, "A slide added on instance A");
        }
        // The deck event reaches the feed after the edit's call returns, so the first state is awaited before the end marker is sent.
        var first = await guest.NextAudienceAsync();
        await world.Pods.A.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(deck));
        var types = new List<string> { first.GetProperty("type").GetString()! };
        while (!types.Contains("audienceEnded"))
        {
            types.Add((await guest.NextAudienceAsync()).GetProperty("type").GetString()!);
        }

        // One publish, from A: B's own deck-event subscription does not publish a second one (D16).
        types.ShouldBe(["audienceState", "audienceEnded"]);
        first.GetProperty("current").GetProperty("count").GetInt32().ShouldBe(PresentingSeed.SLIDES + 1);
    }

    // A wait that fails instead of hanging.
    private static async Task WithinLimitAsync(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit)) != task)
        {
            throw new TimeoutException($"Not done within {Gate.DefaultLimit.TotalSeconds:0.#} s.");
        }
        await task;
    }

    private sealed class World : IAsyncDisposable
    {
        private readonly Lock _registry = new();

        private World(TwoInstances pods)
        {
            Pods = pods;
        }

        public TwoInstances Pods { get; }

        public static SettablePresentations PresentationsOf(TwoInstances.Instance pod) => pod.Services.GetRequiredService<SettablePresentations>();

        public static async Task<World> StartAsync(FakeTimeProvider clock)
        {
            // Each host builds its own seam and its own gated bus.
            var pods = await TwoInstances.StartAsync(clock, configureServices: services =>
            {
                services.AddSingleton<SettablePresentations>().AddSingleton<IPresentations>(provider => provider.GetRequiredService<SettablePresentations>());
                GatedAudienceEvents.Decorate(services);
                FaultyGroups.Register(services);
                services.AddSingleton<LockWatch>().Decorate<ILiveLocks>((sp, inner) => new WatchedLiveLocks(inner, sp.GetRequiredService<LockWatch>()));
                services.Decorate<ILiveLocks>((_, inner) => new LapsingLocks(inner));
            });
            return new World(pods);
        }

        public async Task<(string Deck, string Code)> GoLiveAsync()
        {
            string deck;
            await using (var agent = await McpTestClient.ConnectAsAsync(Pods.A.Factory, TestUser.Sam))
            {
                deck = await PresentingSeed.CreateDeckAsync(agent);
            }
            using var sam = Pods.A.ClientFor(TestUser.Sam);
            var response = await sam.PostAsync($"/api/decks/{deck}/live", null);
            response.EnsureSuccessStatusCode();
            var code = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
            // A's seam began a presentation at Go live; B's learns the same position, as the shared registry would show it.
            PresentationsOf(Pods.B).Set(SettablePresentations.At(deck, 1));
            return (deck, code);
        }

        // What the registry does on an accepted change: record the state, then tell the observers on the pod it happened on.
        public async Task MoveAsync(TwoInstances.Instance pod, string deck, int slide, int step = 0, bool onlyOnThatPod = false)
        {
            var state = SettablePresentations.At(deck, slide, step);
            // The two stand-ins are one registry: without the lock, moves that cross would leave each pod on another slide.
            lock (_registry)
            {
                PresentationsOf(pod).Set(state);
                if (!onlyOnThatPod)
                {
                    PresentationsOf(pod == Pods.A ? Pods.B : Pods.A).Set(state);
                }
            }
            foreach (var observer in pod.Services.GetServices<IPresentationObserver>())
            {
                await observer.OnChangedAsync(state);
            }
        }

        public static async Task<JsonElement> JoinStateAsync(TwoInstances.Instance pod, string code)
        {
            using var anonymous = pod.ClientFor(TestUser.Anonymous);
            return (await anonymous.GetFromJsonAsync<JsonElement>($"/api/join/{code}")).GetProperty("state");
        }

        public ValueTask DisposeAsync() => Pods.DisposeAsync();
    }
}
