using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// The audience feed as two pods use it: A and B share the database and the live state, and guests are on either. The
// presenter's position is one SettablePresentations both hosts see, standing in for the registry's shared state; a test
// plays the registry's part by setting a state and telling one host's observers. Sam owns the deck and goes live on A.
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

        await world.MoveAsync(world.Pods.A, deck, slide: 2);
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
            var final = (await world.Presentations.GetAsync(deck))!;
            last.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(final.Slide);
        }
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

    private sealed class World : IAsyncDisposable
    {
        private World(TwoInstances pods, SettablePresentations presentations)
        {
            Pods = pods;
            Presentations = presentations;
        }

        public TwoInstances Pods { get; }

        public SettablePresentations Presentations { get; }

        public static async Task<World> StartAsync(FakeTimeProvider clock)
        {
            var presentations = new SettablePresentations();
            var pods = await TwoInstances.StartAsync(clock, configureServices: services => services.AddSingleton(presentations).AddSingleton<IPresentations>(presentations));
            return new World(pods, presentations);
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
            return (deck, code);
        }

        // What the registry does on an accepted change: record the state, then tell the observers on the pod it happened on.
        public async Task MoveAsync(TwoInstances.Instance pod, string deck, int slide, int step = 0)
        {
            var state = SettablePresentations.At(deck, slide, step);
            Presentations.Set(state);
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
