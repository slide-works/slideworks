using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.QuickPolls;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.OpenResponses;

// The pump between guests' words and texts and their publishers (SW-2187), through the guest and presenter routes, on a
// word-cloud or open-text slide and on a quick poll. The publishers are the real ones, behind a decorator that counts the
// calls per deck and can hold or fail one; the events are read off the audience bus. The fixture's fake clock drives the
// half second, so nothing here sleeps. The app is shared by the fixture, so every test uses a deck of its own.
[TestFixture]
[CancelAfter(60000)]
public class OpenResponsePumpTests : QuickOpenFixture
{
    private const int ROOM = 20;

    private readonly Watch _watch = new();

    private TimerWatchingClock? _timers;

    private TimerWatchingClock Timers => _timers ??= new TimerWatchingClock(Clock, typeof(OpenResponsePump));

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.AddSingleton<TimeProvider>(_ => Timers);
        services.AddSingleton<IWordCloudPublisher>(provider => new WatchedWords(ActivatorUtilities.CreateInstance<WordCloudPublisher>(provider), _watch));
        services.AddSingleton<IOpenTextPublisher>(provider => new WatchedTexts(ActivatorUtilities.CreateInstance<OpenTextPublisher>(provider), _watch));
    }

    [TearDown]
    public void LetThePublishGo() => _watch.Release();

    [TestCase("slide", "cloud")]
    [TestCase("slide", "text")]
    [TestCase("quick", "cloud")]
    [TestCase("quick", "text")]
    [Category("bite")]
    public async Task Send_WhenManyGuestsSendTogether_ShouldPublishFewTimesAndEndWithEveryAnswer(string where, string preset)
    {
        var room = await OpenRoomAsync(where, preset);
        await using var heard = Listen(room);
        var guests = await GuestsAsync(room, ROOM + 1);
        var before = _watch.CallsFor(room.DeckId);
        await SentAsync(room, guests[0]);
        await PublishedAsync(room, before + 1);

        // The clock stands still, so none of these sends can be published until it is stepped.
        await Task.WhenAll(guests.Skip(1).Select(guest => SentAsync(room, guest)));
        (_watch.CallsFor(room.DeckId) - before).ShouldBe(1);
        await ArmedAsync(room, 1);
        Clock.Advance(OpenResponsePump.Interval);
        await PublishedAsync(room, before + 2);
        await ArmedAsync(room, 2);
        Clock.Advance(OpenResponsePump.Interval);
        var all = _watch.CallsFor(room.DeckId) - before;
        var last = (await heard.EventsAsync()).TakeLast(2).ToList();

        all.ShouldBe(2);
        last.Select(seen => seen.Guests).ShouldBe([ROOM + 1, ROOM + 1]);
        last.ShouldAllBe(seen => seen.Answers == ROOM + 1);
    }

    [TestCase("slide", "cloud")]
    [TestCase("slide", "text")]
    [TestCase("quick", "cloud")]
    [TestCase("quick", "text")]
    [Category("bite")]
    public async Task Send_WhenAPublishIsStillRunning_ShouldReplyWithoutWaitingForIt(string where, string preset)
    {
        var room = await OpenRoomAsync(where, preset);
        var guest = (await GuestsAsync(room, 1))[0];
        var held = _watch.HoldTheNext(room.DeckId);

        var reply = SendTextAsync(room, guest);
        await held.EnteredAsync();
        await Bounded.AwaitAsync(reply, "the guest's reply", TimeSpan.FromSeconds(10));

        (await reply).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [TestCase("slide", "cloud")]
    [TestCase("quick", "text")]
    public async Task Send_WhenItIsTheLastBeforeAQuietSpell_ShouldStillBePublished(string where, string preset)
    {
        var room = await OpenRoomAsync(where, preset);
        await using var heard = Listen(room);
        var guests = await GuestsAsync(room, 3);
        var before = _watch.CallsFor(room.DeckId);
        await SentAsync(room, guests[0]);
        await PublishedAsync(room, before + 1);
        await ArmedAsync(room, 1);

        await SentAsync(room, guests[1]);
        Clock.Advance(OpenResponsePump.Interval);
        await PublishedAsync(room, before + 2);
        await ArmedAsync(room, 2);
        var trailing = (await heard.EventsAsync())[^1].Guests;
        Clock.Advance(OpenResponsePump.Interval);
        // After a quiet half second the next send goes out with no step of the clock.
        await SentAsync(room, guests[2]);
        await PublishedAsync(room, before + 3);
        var afterQuiet = (await heard.EventsAsync())[^1].Guests;

        trailing.ShouldBe(2);
        afterQuiet.ShouldBe(3);
    }

    [TestCase("slide", "text")]
    [TestCase("quick", "cloud")]
    public async Task Send_WhenThePublishThrows_ShouldStillReplyOkAndTryAgain(string where, string preset)
    {
        var room = await OpenRoomAsync(where, preset);
        await using var heard = Listen(room);
        var guest = (await GuestsAsync(room, 1))[0];
        var before = _watch.CallsFor(room.DeckId);
        _watch.FailNext(room.DeckId);

        using var reply = await SendTextAsync(room, guest);
        await PublishedAsync(room, before + 1);
        await ArmedAsync(room, 1);
        var failed = await heard.EventsAsync();
        Clock.Advance(OpenResponsePump.Interval);
        await PublishedAsync(room, before + 2);
        var retried = await heard.EventsAsync();

        reply.StatusCode.ShouldBe(HttpStatusCode.OK);
        failed.ShouldBeEmpty();
        retried.Select(seen => seen.Guests).ShouldBe([1, 1]);
    }

    [TestCase("slide", "cloud", "hide")]
    [TestCase("slide", "text", "close")]
    [TestCase("quick", "text", "hide")]
    [TestCase("quick", "cloud", "close")]
    public async Task PresenterAction_WhenASendIsWaitingItsTurn_ShouldBePublishedAtOnceAndStayThatWay(string where, string preset, string action)
    {
        var room = await OpenRoomAsync(where, preset);
        await using var heard = Listen(room);
        var guests = await GuestsAsync(room, 2);
        var before = _watch.CallsFor(room.DeckId);
        await SentAsync(room, guests[0]);
        await PublishedAsync(room, before + 1);
        await ArmedAsync(room, 1);
        await SentAsync(room, guests[1]);
        _ = await heard.EventsAsync();

        await ActAsync(room, action);
        var atOnce = await heard.EventsAsync();
        Clock.Advance(OpenResponsePump.Interval);
        await PublishedAsync(room, before + 3);
        var paced = await heard.EventsAsync();

        atOnce.ShouldNotBeEmpty();
        paced.ShouldNotBeEmpty();
        paced.ShouldAllBe(seen => seen.Revision >= atOnce[0].Revision);
        if (action == "close")
        {
            atOnce.Concat(paced).ShouldAllBe(seen => seen.Phase == OpenResponsePhase.Closed);
        }
        else
        {
            // Both guests sent the same word, which the hide takes from the room; of their two texts it takes one.
            var left = preset == "cloud" ? 0 : 1;
            atOnce.Concat(paced).Where(seen => seen.Target == OpenResponseTarget.Audience).ShouldAllBe(seen => seen.Shown == left);
        }
    }

    [TestCase("quick", "cloud", "dismiss")]
    [TestCase("quick", "text", "dismiss")]
    [TestCase("quick", "cloud", "end")]
    [TestCase("slide", "text", "end")]
    public async Task Send_WhenTheQuestionIsGoneBeforeItsTurn_ShouldPublishNothingMore(string where, string preset, string gone)
    {
        var room = await OpenRoomAsync(where, preset);
        await using var heard = Listen(room);
        var guests = await GuestsAsync(room, 2);
        var before = _watch.CallsFor(room.DeckId);
        await SentAsync(room, guests[0]);
        await PublishedAsync(room, before + 1);
        await ArmedAsync(room, 1);
        await SentAsync(room, guests[1]);
        if (gone == "dismiss")
        {
            await MoveAsync(room.DeckId, room.Asked!.Deck.Slide);
        }
        else
        {
            using var ended = await Client.DeleteAsync($"/api/decks/{room.DeckId}/live");
            ended.EnsureSuccessStatusCode();
        }
        var until = await heard.EventsAsync();
        var called = _watch.CallsFor(room.DeckId);

        Clock.Advance(OpenResponsePump.Interval);
        await PublishedAsync(room, called + 1);
        var after = await heard.EventsAsync();

        until.ShouldNotBeEmpty();
        after.ShouldBeEmpty();
    }

    [TestCase("cloud", "cloud")]
    [TestCase("text", "text")]
    [TestCase("cloud", "text")]
    [Category("bite")]
    public async Task Send_WhenTwoSlidesOfADeckChangeInsideTheHalfSecond_ShouldPublishBoth(string first, string second)
    {
        var rooms = await OpenSlidesAsync(first, second);
        await using var heard = Listen(rooms[0]);
        var guests = await GuestsAsync(rooms[0], 2);
        var before = _watch.CallsFor(rooms[0].DeckId);
        await SentAsync(rooms[0], guests[0]);
        await PublishedAsync(rooms[0], before + 1);
        await ArmedAsync(rooms[0], 1);
        _ = await heard.EventsAsync();

        await SentAsync(rooms[0], guests[1]);
        await SentAsync(rooms[1], guests[1]);
        Clock.Advance(OpenResponsePump.Interval);
        // The window is armed again only once everything it took has been published.
        await ArmedAsync(rooms[0], 2);
        var published = await heard.EventsAsync();

        published.Select(seen => (seen.Slide, seen.Guests)).Distinct().ShouldBe([(rooms[0].Slide, 2), (rooms[1].Slide, 1)], ignoreOrder: true);
    }

    [TestCase("cloud")]
    [TestCase("text")]
    public async Task Send_WhenAnotherDecksPublishIsStillRunning_ShouldPublishThisDecksMeanwhile(string preset)
    {
        var held = await OpenRoomAsync("slide", preset);
        var free = await OpenRoomAsync("slide", preset);
        await using var heard = Listen(free);
        var heldGuest = (await GuestsAsync(held, 1))[0];
        var freeGuest = (await GuestsAsync(free, 1))[0];
        var (heldBefore, freeBefore) = (_watch.CallsFor(held.DeckId), _watch.CallsFor(free.DeckId));
        var gate = _watch.HoldTheNext(held.DeckId);
        await SentAsync(held, heldGuest);
        await gate.EnteredAsync();

        await SentAsync(free, freeGuest);
        await PublishedAsync(free, freeBefore + 1);
        var meanwhile = await heard.EventsAsync();
        var heldMeanwhile = _watch.CallsFor(held.DeckId) - heldBefore;
        _watch.Release();
        await PublishedAsync(held, heldBefore + 1);

        meanwhile.Select(seen => seen.Guests).ShouldBe([1, 1]);
        heldMeanwhile.ShouldBe(0);
    }

    private async Task<Room> OpenRoomAsync(string where, string preset)
    {
        if (where == "quick")
        {
            var deck = await LiveDeckAsync();
            var asked = await AskAsync(deck, preset);
            return new Room(deck.DeckId, deck.Code, SLIDE, deck.SessionId, preset, asked.Round, asked);
        }

        return (await OpenSlidesAsync(preset))[0];
    }

    // One live deck with a word-cloud or open-text slide for each preset, its round opened.
    private async Task<IReadOnlyList<Room>> OpenSlidesAsync(params string[] presets)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(agent);
        string[] layouts = [.. presets.Select(preset => preset == "cloud" ? "word-cloud" : "open-text")];
        foreach (var layout in layouts)
        {
            await DeckSeed.AddSlideAsync(agent, deckId, layout, """{"question":"One word for how this sprint felt?"}""");
        }
        using var live = await Client.PostAsync($"/api/decks/{deckId}/live", null);
        live.EnsureSuccessStatusCode();
        var sessionId = Guid.Parse((await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sessionId").GetString()!);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var code = await db.Decks.Where(d => d.Id == deckId).Select(d => d.JoinCode).SingleAsync();
        var slides = await db.Slides.Where(s => s.DeckId == deckId && layouts.Contains(s.Layout)).OrderBy(s => s.Position).Select(s => s.Position + 1).ToListAsync();
        var rooms = new List<Room>();
        foreach (var (slide, preset) in slides.Zip(presets))
        {
            using var opened = await Client.PostAsync($"/api/decks/{deckId}/slides/{slide}/response/open", null);
            opened.StatusCode.ShouldBe(HttpStatusCode.OK, await opened.Content.ReadAsStringAsync());
            var round = (await opened.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("round").GetString()!;
            rooms.Add(new Room(deckId, code, slide, sessionId, preset, round, null));
        }
        return rooms;
    }

    private async Task<IReadOnlyList<string>> GuestsAsync(Room room, int count)
    {
        var guests = new List<string>();
        for (var i = 0; i < count; i++)
        {
            guests.Add(await JoinedGuestAsync(new SeededPoll(room.DeckId, room.Slide, Guid.Empty, room.SessionId, room.Code, room.Slide)));
        }
        return guests;
    }

    private Task<HttpResponseMessage> SendTextAsync(Room room, string guest)
    {
        var cloud = room.Preset == "cloud";
        return AsGuestAsync(
            HttpMethod.Put,
            $"/api/join/{room.Code}/slides/{room.Slide}/{(cloud ? "words" : "answer")}",
            guest,
            cloud ? new { round = room.Round, revision = 0, words = new[] { "Calm" } } : new { round = room.Round, revision = 0, text = "Calm" });
    }

    private async Task SentAsync(Room room, string guest)
    {
        using var reply = await SendTextAsync(room, guest);
        reply.StatusCode.ShouldBe(HttpStatusCode.OK, await reply.Content.ReadAsStringAsync());
    }

    private async Task ActAsync(Room room, string action)
    {
        var response = $"/api/decks/{room.DeckId}/slides/{room.Slide}/response";
        using var reply = action == "hide"
            ? await Client.PostAsJsonAsync($"{response}/entries/1/hide", new { round = room.Round })
            : await CloseAsync(room);
        reply.StatusCode.ShouldBe(HttpStatusCode.OK, await reply.Content.ReadAsStringAsync());
    }

    // A quick poll is closed by its own route, a slide's question by the slide's.
    private Task<HttpResponseMessage> CloseAsync(Room room)
        => room.Asked is { } asked
            ? QuickAsync(asked, "close")
            : Client.PostAsync($"/api/decks/{room.DeckId}/slides/{room.Slide}/response/close", null);

    private Task PublishedAsync(Room room, int calls) => _watch.WhenCalledAsync(room.DeckId, calls);

    private Task ArmedAsync(Room room, int count) => Bounded.AwaitAsync(Timers.ArmedAsync(room.DeckId, count), "the pump's window timer", TimeSpan.FromSeconds(10));

    private Listener Listen(Room room) => new(Factory.Services.GetRequiredService<IAudienceEvents>(), room.DeckId);

    private sealed record Room(string DeckId, string Code, int Slide, Guid SessionId, string Preset, string Round, Asked? Asked);

    // What one word-cloud or open-text event says. Answers counts what the guests sent; Shown, those not hidden.
    private sealed record Seen(int Slide, OpenResponseTarget Target, OpenResponsePhase Phase, int Revision, int Guests, int Answers, int Shown);

    // The deck's word-cloud and open-text events, but for the gone events of quick polls.
    private sealed class Listener : IAsyncDisposable
    {
        private readonly Channel<AudienceEvent> _received = Channel.CreateUnbounded<AudienceEvent>();
        private readonly IAudienceEvents _bus;
        private readonly IDisposable _subscription;
        private readonly string _deckId;

        public Listener(IAudienceEvents bus, string deckId)
        {
            (_bus, _deckId) = (bus, deckId);
            _subscription = bus.Subscribe(deckId, e => _received.Writer.WriteAsync(e).AsTask());
        }

        // The events sent since the last call, up to a marker published now.
        public async Task<IReadOnlyList<Seen>> EventsAsync()
        {
            var marker = new AudienceEnded(_deckId);
            await _bus.PublishAsync(marker);
            var seen = new List<Seen>();
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            for (var next = await _received.Reader.ReadAsync(timeout.Token); !ReferenceEquals(next, marker); next = await _received.Reader.ReadAsync(timeout.Token))
            {
                // Gone events of quick polls are left out.
                if (next is WordCloudTally cloud && cloud.Quick?.Dismissed != true)
                {
                    seen.Add(new(cloud.Slide, cloud.Target, cloud.Phase, cloud.Revision, cloud.Guests, cloud.Words.Sum(w => w.Count), cloud.Words.Count(w => !w.Hidden)));
                }
                else if (next is OpenTextTally text && text.Quick?.Dismissed != true)
                {
                    seen.Add(new(text.Slide, text.Target, text.Phase, text.Revision, text.Guests, text.Answers.Count, text.Answers.Count(a => !a.Hidden)));
                }
            }
            return seen;
        }

        public ValueTask DisposeAsync()
        {
            _subscription.Dispose();
            return ValueTask.CompletedTask;
        }
    }

    // Counts the publisher calls per deck, failed ones included, and holds or fails the next one for a deck.
    private sealed class Watch
    {
        private readonly CallCounter _counter = new();
        private readonly Lock _lock = new();
        private readonly HashSet<string> _failNext = new(StringComparer.Ordinal);
        private Gate _gate = new();

        public int CallsFor(string deckId) => _counter.CallsFor(deckId);

        public Task WhenCalledAsync(string deckId, int count) => _counter.WhenCalledAsync(deckId, count);

        public void FailNext(string deckId)
        {
            lock (_lock)
            {
                _failNext.Add(deckId);
            }
        }

        public Gate HoldTheNext(string deckId)
        {
            _gate = new Gate();
            _gate.Arm(deckId);
            return _gate;
        }

        public void Release() => _gate.Release();

        public async Task RunAsync(string deckId, Func<Task> publish)
        {
            var failed = true;
            try
            {
                await _gate.PassAsync(deckId);
                lock (_lock)
                {
                    if (_failNext.Remove(deckId))
                    {
                        throw new InvalidOperationException("publish failed");
                    }
                }
                await publish();
                failed = false;
            }
            finally
            {
                _counter.Record(deckId, failed);
            }
        }
    }

    private sealed class WatchedWords(IWordCloudPublisher inner, Watch watch) : IWordCloudPublisher
    {
        public Task PublishAsync(string deckId, int slide, CancellationToken cancellationToken)
            => watch.RunAsync(deckId, () => inner.PublishAsync(deckId, slide, cancellationToken));
    }

    private sealed class WatchedTexts(IOpenTextPublisher inner, Watch watch) : IOpenTextPublisher
    {
        public Task PublishAsync(string deckId, int slide, CancellationToken cancellationToken)
            => watch.RunAsync(deckId, () => inner.PublishAsync(deckId, slide, cancellationToken));
    }
}
