using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

// Reading in (SW-886 K11): the roster counts guests per placed language, the pump publishes readingIn to the owner at most
// once a second per deck, and the live view carries the same counts. The real hub, roster, relay and pump. The counts are
// read through GET /api/decks/{id}/live (IReadingIn.CurrentAsync, which the pump publishes too) once a barrier proves the
// hub has handled the guest's call; the pump's pace is read from the owner's frames while the fake clock is stepped. Sam
// owns every deck, which offers th then ja after the primary en unless a test says otherwise.
[TestFixture]
[CancelAfter(60000)]
public class ReadingInTests : ApiTestFixture
{
    private readonly List<IAsyncDisposable> _connections = [];
    private Gate _gate = new();

    [TearDown]
    public async Task DisconnectAsync()
    {
        _gate.Release();
        _gate = new Gate();
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task ReadingIn_WhenGuestsPickLanguages_ShouldCountEachEffectiveLanguage()
    {
        var (deck, code) = await LiveDeckAsync();
        await JoinAsync(code, "ja");
        await JoinAsync(code, "th");
        await JoinAsync(code, "th");
        await JoinAsync(code);

        var reading = await ReadingInAsync(deck);

        reading.ShouldBe([new ReadingInCount("en", 1), new ReadingInCount("th", 2), new ReadingInCount("ja", 1)]);
    }

    [Test]
    public async Task ReadingIn_WhenAGuestPicksALanguageTheDeckDoesNotOffer_ShouldCountThemInThePrimary()
    {
        var (deck, code) = await LiveDeckAsync();
        await JoinAsync(code, "ko");
        await JoinAsync(code, "th");

        var reading = await ReadingInAsync(deck);

        reading.ShouldBe([new ReadingInCount("en", 1), new ReadingInCount("th", 1)]);
    }

    [Test]
    public async Task ReadingIn_WhenOneGuestHasTwoTabsInOneLanguage_ShouldCountThemOnce()
    {
        var (deck, code) = await LiveDeckAsync();
        var first = await JoinAsync(code, "th");
        await JoinAsync(code, "th", first.GuestId);

        var reading = await ReadingInAsync(deck);

        reading.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
    }

    // Go live publishes at once and opens the window; the joins are marked in it and go out together when the clock passes
    // it, which opens the next second. The leave is marked in that one, so only its mark makes the frame after.
    [Test]
    public async Task ReadingIn_WhenAGuestDisconnects_ShouldDrop()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        var owner = await WatcherAsync(deck);
        var code = await GoLiveAsync(deck);
        await NextReadingInFrameAsync(owner);
        await JoinAsync(code, "th");
        var leaving = await JoinAsync(code, "th");
        Clock.Advance(ReadingInPump.Interval);
        var counted = await NextReadingInFrameAsync(owner);
        using var leaves = new JoinedCounts(Bus, deck);

        await leaving.DisposeAsync();
        // The hub publishes the leave's joined count after the roster lets the connection go, and marks Reading in then.
        var joinedAfterLeave = await leaves.NextAsync();
        Clock.Advance(ReadingInPump.Interval);
        var dropped = await NextReadingInFrameAsync(owner);
        var reading = await ReadingInAsync(deck);

        CountsOf(counted).ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 2)]);
        joinedAfterLeave.ShouldBe(2);
        CountsOf(dropped).ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
        reading.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
    }

    // The join takes the connection off the first deck's roster, so the first deck's owner hears it leave.
    [Test]
    public async Task ReadingIn_WhenAGuestJoinsAnotherDeck_ShouldDropFromTheFirst()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        var owner = await WatcherAsync(deck);
        var code = await GoLiveAsync(deck);
        await NextReadingInFrameAsync(owner);
        var guest = await JoinAsync(code, "th");
        Clock.Advance(ReadingInPump.Interval);
        var counted = await NextReadingInFrameAsync(owner);
        var (_, otherCode) = await LiveDeckAsync();

        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", otherCode);
        Clock.Advance(ReadingInPump.Interval);
        var dropped = await NextReadingInFrameAsync(owner);

        CountsOf(counted).ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
        CountsOf(dropped).ShouldBe([new ReadingInCount("en", 0)]);
    }

    // A pump of the test's own publishes into a double that holds its first publish open. The changes and seconds meanwhile
    // leave one mark, so when it ends exactly one publish follows, with the latest counts. A publish queued per tick would
    // send those counts again before the marker's, which is published a second after that one.
    [Test]
    public async Task ReadingIn_WhenAPublishIsHeldOpen_ShouldSendOnlyTheLatestOnceItEnds()
    {
        var (deck, code) = await LiveDeckAsync();
        await JoinAsync(code, "th");
        var publishes = new HeldReadingIn(_gate);
        using var pump = new ReadingInPump(Factory.Services.GetRequiredService<IServiceScopeFactory>(), publishes, Clock, NullLogger<ReadingInPump>.Instance);
        _gate.Arm(deck);

        pump.Changed(deck);
        await _gate.EnteredAsync();
        await JoinAsync(code, "th");
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        await JoinAsync(code, "ja");
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        Clock.Advance(ReadingInPump.Interval);
        var startedWhileHeld = publishes.Started;
        _gate.Release();
        var held = await publishes.NextAsync();
        var after = await publishes.NextAsync();
        await JoinAsync(code, "ja");
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        var marker = await publishes.NextAsync();

        startedWhileHeld.ShouldBe(1);
        held.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
        after.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 2), new ReadingInCount("ja", 1)]);
        marker.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 2), new ReadingInCount("ja", 2)]);
    }

    // The window opens with the first switch, which goes at once; the other 19 land inside its second and go out together,
    // with the latest counts, when the clock passes it. Every count in between differs from both, so a publish per switch
    // would show up as the frame after the first.
    [Test]
    public async Task ReadingIn_WhenTwentySwitchWithinASecond_ShouldSendTheFirstThenTheLatest()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        var owner = await WatcherAsync(deck);
        var code = await GoLiveAsync(deck);
        var guests = new List<GuestClient>();
        for (var i = 0; i < 20; i++)
        {
            guests.Add(await JoinAsync(code));
        }
        // Closes the window go live and the joins opened: the first second publishes what they marked, the second has nothing.
        Clock.Advance(ReadingInPump.Interval);
        Clock.Advance(ReadingInPump.Interval);

        await guests[0].Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        var first = await NextReadingInAsync(owner, counts => counts.Contains(new ReadingInCount("th", 1)));
        foreach (var guest in guests.Skip(1))
        {
            await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        }
        Clock.Advance(ReadingInPump.Interval);
        var latest = await NextReadingInFrameAsync(owner);
        await Bus.PublishAsync(new ReadingIn(deck, null));
        var marker = await NextReadingInFrameAsync(owner);

        first.ShouldBe([new ReadingInCount("en", 19), new ReadingInCount("th", 1)]);
        CountsOf(latest).ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 20)]);
        marker.GetProperty("counts").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task ReadingIn_WhenTranslationsAreTurnedOff_ShouldSendNullCounts()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        var owner = await WatcherAsync(deck);
        var code = await GoLiveAsync(deck);
        await NextReadingInFrameAsync(owner);
        await JoinAsync(code, "th");
        Clock.Advance(ReadingInPump.Interval);
        var counted = await NextReadingInFrameAsync(owner);
        // Closes the window that frame opened: nothing was marked in it.
        Clock.Advance(ReadingInPump.Interval);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        await SlideCalls.OkAsync(agent, "set_translations", new { deck, enabled = false });
        // set_translations refreshes the audience before it answers, and that regroup marks Reading in: it goes at once.
        var off = await NextReadingInFrameAsync(owner, frame => !HasCounts(frame));
        var live = await GetLiveAsync(deck);

        CountsOf(counted).ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
        off.GetProperty("counts").ValueKind.ShouldBe(JsonValueKind.Null);
        live.GetProperty("readingIn").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    // The deck goes live untranslated, so the pump publishes nothing for it, and translations go on in storage with no change
    // that marks Reading in: the presenter's counts come only from the live view. Turning them off still hides them.
    [Test]
    public async Task ReadingIn_WhenCountsWereSeenOnlyInTheLiveView_ShouldSendNullCountsWhenTurnedOff()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var owner = await WatcherAsync(deck);
        await GoLiveAsync(deck);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th", "ja");
        var seen = await ReadingInAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        await SlideCalls.OkAsync(agent, "set_translations", new { deck, enabled = false });
        // Go live's mark and the switch's land in go live's window, which publishes when the clock passes it.
        Clock.Advance(ReadingInPump.Interval);
        var off = await NextReadingInFrameAsync(owner);

        seen.ShouldBe([new ReadingInCount("en", 0)]);
        off.GetProperty("counts").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task ReadingIn_WhenNobodyReadsALanguage_ShouldLeaveItOutButKeepThePrimary()
    {
        var (deck, code) = await LiveDeckAsync();
        await JoinAsync(code, "ja");
        await JoinAsync(code, "ja");

        var reading = await ReadingInAsync(deck);

        reading.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("ja", 2)]);
    }

    // SW-633's pair test: the owner's frame for live.json's room (31 en, 9 th, 5 ja, 2 es) is audience-events.json's
    // readingIn exactly, which B2's client fixture is built from. The guests join in the reverse order, and alphabetical
    // order would put es before ja and th, so only the deck's list order (th, ja, es) gives the sample's.
    [Test]
    public async Task ReadingIn_WhenSeededAsTheSample_ShouldEqualTheSample()
    {
        var sample = AudienceEventSample("readingIn");
        var deck = await TranslatedDeckAsync("th", "ja", "es");
        var owner = await WatcherAsync(deck);
        var code = await GoLiveAsync(deck);
        foreach (var count in sample.GetProperty("counts").EnumerateArray().Reverse())
        {
            var language = count.GetProperty("code").GetString()!;
            for (var i = 0; i < count.GetProperty("count").GetInt32(); i++)
            {
                await JoinAsync(code, language);
            }
        }

        Clock.Advance(ReadingInPump.Interval);
        var frame = await NextReadingInFrameAsync(owner, frame => HasCounts(frame) && CountsOf(frame).Sum(count => count.Count) == 47);

        JsonElement.DeepEquals(frame, sample).ShouldBeTrue(frame.GetRawText());
    }

    private IAudienceEvents Bus => Factory.Services.GetRequiredService<IAudienceEvents>();

    private async Task<(string Deck, string Code)> LiveDeckAsync()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        return (deck, await GoLiveAsync(deck));
    }

    private async Task<string> TranslatedDeckAsync(params string[] languages)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", languages);
        return deck;
    }

    private async Task<string> GoLiveAsync(string deck)
    {
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
    }

    private async Task<JsonElement> GetLiveAsync(string deck)
    {
        var response = await Client.GetAsync($"/api/decks/{deck}/live");
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task<IReadOnlyList<ReadingInCount>> ReadingInAsync(string deck) => CountsOf(await GetLiveAsync(deck));

    // A guest joins and, when a language is given, picks it. Both calls have returned, so the hub has placed the connection.
    private async Task<GuestClient> JoinAsync(string code, string? language = null, string? guestId = null)
    {
        var guest = await GuestClient.ConnectAsync(Factory, guestId: guestId);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        if (language != null)
        {
            await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, language);
        }
        return guest;
    }

    private async Task<HubReceiver> WatcherAsync(string deck)
    {
        var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        _connections.Add(owner);
        await owner.Connection.InvokeAsync("WatchAudience", deck);
        return owner;
    }

    // The owner's next readingIn frame; joined counts before it are skipped.
    private static Task<JsonElement> NextReadingInFrameAsync(HubReceiver owner) => NextReadingInFrameAsync(owner, _ => true);

    // The owner's first readingIn frame that passes the test; earlier frames (go live's and the joins') are skipped.
    private static async Task<JsonElement> NextReadingInFrameAsync(HubReceiver owner, Func<JsonElement, bool> wanted)
    {
        while (true)
        {
            var frame = await owner.NextAudienceAsync();
            if (frame.GetProperty("type").GetString() == "readingIn" && wanted(frame))
            {
                return frame;
            }
        }
    }

    // The counts of the owner's first readingIn frame that has counts and passes the test.
    private static async Task<IReadOnlyList<ReadingInCount>> NextReadingInAsync(HubReceiver owner, Func<IReadOnlyList<ReadingInCount>, bool> wanted)
        => CountsOf(await NextReadingInFrameAsync(owner, frame => HasCounts(frame) && wanted(CountsOf(frame))));

    private static bool HasCounts(JsonElement frame) => frame.GetProperty("counts").ValueKind != JsonValueKind.Null;

    // A live view's readingIn or a frame's counts, as records; either must be a list.
    private static IReadOnlyList<ReadingInCount> CountsOf(JsonElement view)
    {
        var counts = view.TryGetProperty("readingIn", out var reading) ? reading : view.GetProperty("counts");
        return [.. counts.EnumerateArray().Select(count => new ReadingInCount(count.GetProperty("code").GetString()!, count.GetProperty("count").GetInt32()))];
    }

    private static JsonElement AudienceEventSample(string name)
    {
        using var contract = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "audience-events.json")));
        return contract.RootElement.GetProperty(name).Clone();
    }

    // The joinedCount events published on the bus for a deck, in order: a barrier for "the hub has handled that leave".
    private sealed class JoinedCounts : IDisposable
    {
        private readonly IDisposable _subscription;
        private readonly Channel<int> _counts = Channel.CreateUnbounded<int>();

        public JoinedCounts(IAudienceEvents bus, string deck)
        {
            _subscription = bus.Subscribe(deck, e => e is JoinedCount count ? WriteAsync(count.Count) : Task.CompletedTask);
        }

        public async Task<int> NextAsync()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            return await _counts.Reader.ReadAsync(timeout.Token);
        }

        public void Dispose() => _subscription.Dispose();

        private Task WriteAsync(int count)
        {
            _counts.Writer.TryWrite(count);
            return Task.CompletedTask;
        }
    }

    // The bus of a pump the test builds itself: it keeps the counts of each readingIn published, counting it as started before
    // it passes the gate, where the armed deck's next publish is held until the test releases it.
    private sealed class HeldReadingIn(Gate gate) : IAudienceEvents
    {
        private readonly Channel<IReadOnlyList<ReadingInCount>?> _published = Channel.CreateUnbounded<IReadOnlyList<ReadingInCount>?>();
        private int _started;

        public int Started => Volatile.Read(ref _started);

        public async Task PublishAsync(AudienceEvent audienceEvent)
        {
            if (audienceEvent is ReadingIn reading)
            {
                Interlocked.Increment(ref _started);
                _published.Writer.TryWrite(reading.Counts);
                await gate.PassAsync(reading.DeckId);
            }
        }

        public IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler) => throw new NotSupportedException("The pump only publishes.");

        // The counts of the next readingIn published; this test's decks have translations on, so each carries counts.
        public async Task<IReadOnlyList<ReadingInCount>> NextAsync()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            return await _published.Reader.ReadAsync(timeout.Token) ?? throw new InvalidOperationException("The pump published counts: null.");
        }
    }
}
