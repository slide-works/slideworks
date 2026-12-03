using System.Collections.Concurrent;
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

    // A pump of the test's own whose first publish starts a second late, as a slow thread-pool start would. Its second is
    // timed from that start, so the change marked meanwhile goes out a second after it, not as soon as it ends. A second timed
    // from when the publish was queued would have passed already and let the next one start straight after the first.
    [Test]
    public async Task ReadingIn_WhenAPublishStartsLate_ShouldStartTheNextASecondAfterIt()
    {
        var (deck, code) = await LiveDeckAsync();
        var publishes = new HeldReadingIn(_gate);
        var scopes = new PumpScopes(Factory.Services.GetRequiredService<IServiceScopeFactory>(), Clock);
        using var pump = new ReadingInPump(scopes, publishes, Clock, NullLogger<ReadingInPump>.Instance);
        scopes.HoldNext();

        pump.Changed(deck);
        try
        {
            await scopes.HeldAsync();
            Clock.Advance(ReadingInPump.Interval);
            await JoinAsync(code, "th");
            pump.Changed(deck);
        }
        finally
        {
            // A failing step must not leave the publish thread held for the gate's limit, which would delay the tests after it.
            scopes.Release();
        }
        var first = await publishes.NextAsync();
        await JoinAsync(code, "ja");
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        var next = await publishes.NextAsync();
        var starts = scopes.Starts();

        first.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1)]);
        next.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1), new ReadingInCount("ja", 1)]);
        (starts[1] - starts[0]).ShouldBe(ReadingInPump.Interval);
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
        await NextReadingInFrameAsync(owner);
        var guests = new List<GuestClient>();
        for (var i = 0; i < 20; i++)
        {
            guests.Add(await JoinAsync(code));
        }
        // Closes the window go live and the joins opened: the first second publishes what they marked, and once that frame
        // is in (so its publish has started its own second) the second step passes that second with nothing marked.
        Clock.Advance(ReadingInPump.Interval);
        await NextReadingInAsync(owner, counts => counts.Contains(new ReadingInCount("en", 20)));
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

    // A pump of the test's own. The deck goes live untranslated, so go live's publish sends nothing; once its scope has closed
    // it has read, and translations go on in storage with no change that marks Reading in: the presenter's counts come only
    // from the live view's read (CurrentAsync). Turning them off still hides them, in go live's window when the clock passes it.
    [Test]
    public async Task ReadingIn_WhenCountsWereSeenOnlyInTheLiveView_ShouldSendNullCountsWhenTurnedOff()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await GoLiveAsync(deck);
        var publishes = new HeldReadingIn(_gate);
        var scopes = new PumpScopes(Factory.Services.GetRequiredService<IServiceScopeFactory>(), Clock);
        using var pump = new ReadingInPump(scopes, publishes, Clock, NullLogger<ReadingInPump>.Instance);
        pump.Changed(deck);
        await scopes.ClosedAsync();
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th", "ja");
        var seen = await pump.CurrentAsync(deck);

        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, false, "en", "th", "ja");
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        var off = await publishes.NextAsync();

        seen.ShouldBe([new ReadingInCount("en", 0)]);
        off.ShouldBeNull();
    }

    // A pump of the test's own. The deck showed counts in its first session, which ended; the end's publish finds it not live
    // and drops the mark, so going live again untranslated sends no stray counts: null, and the next frame is the counts once
    // translations go on again. Each publish that sends nothing is waited for by its scope closing.
    [Test]
    public async Task ReadingIn_WhenADeckThatShowedCountsGoesLiveAgainUntranslated_ShouldSendNoNullCounts()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        await GoLiveAsync(deck);
        var publishes = new HeldReadingIn(_gate);
        var scopes = new PumpScopes(Factory.Services.GetRequiredService<IServiceScopeFactory>(), Clock);
        using var pump = new ReadingInPump(scopes, publishes, Clock, NullLogger<ReadingInPump>.Instance);
        pump.Changed(deck);
        var shown = await publishes.NextAsync();
        await scopes.ClosedAsync();
        (await Client.DeleteAsync($"/api/decks/{deck}/live")).EnsureSuccessStatusCode();
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        await scopes.ClosedAsync();
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, false, "en", "th", "ja");

        await GoLiveAsync(deck);
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        await scopes.ClosedAsync();
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th", "ja");
        pump.Changed(deck);
        Clock.Advance(ReadingInPump.Interval);
        var next = await publishes.NextAsync();

        shown.ShouldBe([new ReadingInCount("en", 0)]);
        next.ShouldBe([new ReadingInCount("en", 0)]);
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

    // Only the headphones change: one frame carries it, and the frame after the second passes has nothing new.
    [Test]
    public async Task ReadingIn_WhenOnlyListenersChange_ShouldPublishOnce()
    {
        var deck = await TranslatedDeckAsync("th", "ja");
        var owner = await WatcherAsync(deck);
        var code = await GoLiveAsync(deck);
        await NextReadingInFrameAsync(owner);
        var guest = await JoinAsync(code, "th");
        Clock.Advance(ReadingInPump.Interval);
        await NextReadingInAsync(owner, counts => counts.Contains(new ReadingInCount("th", 1)));
        Clock.Advance(ReadingInPump.Interval);

        await guest.Connection.InvokeAsync("SetListening", code, true);
        var listening = await NextReadingInAsync(owner, counts => counts.Contains(new ReadingInCount("th", 1, 1)));
        Clock.Advance(ReadingInPump.Interval);
        await Bus.PublishAsync(new ReadingIn(deck, null));
        var marker = await NextReadingInFrameAsync(owner);

        listening.ShouldBe([new ReadingInCount("en", 0), new ReadingInCount("th", 1, 1)]);
        marker.GetProperty("counts").ValueKind.ShouldBe(JsonValueKind.Null);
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
        // Go live's frame: its publish has started its second, so the step below passes that second and nothing else.
        await NextReadingInFrameAsync(owner);
        foreach (var count in sample.GetProperty("counts").EnumerateArray().Reverse())
        {
            var language = count.GetProperty("code").GetString()!;
            var listeners = count.GetProperty("listeners").GetInt32();
            for (var i = 0; i < count.GetProperty("count").GetInt32(); i++)
            {
                var guest = await JoinAsync(code, language);
                if (i < listeners)
                {
                    await guest.Connection.InvokeAsync("SetListening", code, true);
                }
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
        return [.. counts.EnumerateArray().Select(count => new ReadingInCount(count.GetProperty("code").GetString()!, count.GetProperty("count").GetInt32(), count.GetProperty("listeners").GetInt32()))];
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

        // The counts of the next readingIn published: null for a counts: null event.
        public async Task<IReadOnlyList<ReadingInCount>?> NextAsync()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            return await _published.Reader.ReadAsync(timeout.Token);
        }
    }

    // The scope factory of a pump the test builds itself. A publish opens its scope as it starts and closes it once it has
    // read and published, so the test can hold the next publish before it starts (as a late thread-pool start would), read the
    // fake clock at each start, and wait until a publish that sends nothing is over. Opening a scope is synchronous, so the
    // hold blocks the publish's thread, and gives up after Gate.DefaultLimit.
    private sealed class PumpScopes(IServiceScopeFactory inner, TimeProvider clock) : IServiceScopeFactory
    {
        private readonly object _sync = new();
        private readonly TaskCompletionSource _held = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly ConcurrentQueue<DateTimeOffset> _starts = new();
        private readonly Channel<bool> _closed = Channel.CreateUnbounded<bool>();
        private bool _holdNext;
        private bool _holding;

        public void HoldNext()
        {
            lock (_sync)
            {
                _holdNext = true;
            }
        }

        public void Release()
        {
            lock (_sync)
            {
                _holding = false;
                Monitor.PulseAll(_sync);
            }
        }

        public IServiceScope CreateScope()
        {
            lock (_sync)
            {
                if (_holdNext)
                {
                    _holdNext = false;
                    _holding = true;
                    _held.TrySetResult();
                }
                while (_holding)
                {
                    if (!Monitor.Wait(_sync, Gate.DefaultLimit))
                    {
                        throw new TimeoutException("The held publish was not released.");
                    }
                }
            }
            _starts.Enqueue(clock.GetUtcNow());
            return new ClosingScope(inner.CreateScope(), _closed.Writer);
        }

        // Completes once the held publish has reached its scope.
        public async Task HeldAsync()
        {
            if (await Task.WhenAny(_held.Task, Task.Delay(Gate.DefaultLimit)) != _held.Task)
            {
                throw new TimeoutException("No publish reached the scope factory.");
            }
        }

        // The fake clock when each publish started, in order.
        public IReadOnlyList<DateTimeOffset> Starts() => [.. _starts];

        // Completes when the next scope closes: one per publish, in order (and one per CurrentAsync, which tests read last).
        public async Task ClosedAsync()
        {
            using var timeout = new CancellationTokenSource(Gate.DefaultLimit);
            await _closed.Reader.ReadAsync(timeout.Token);
        }
    }

    private sealed class ClosingScope(IServiceScope inner, ChannelWriter<bool> closed) : IServiceScope, IAsyncDisposable
    {
        public IServiceProvider ServiceProvider => inner.ServiceProvider;

        public void Dispose()
        {
            inner.Dispose();
            closed.TryWrite(true);
        }

        // The pump's AsyncServiceScope disposes through this one.
        async ValueTask IAsyncDisposable.DisposeAsync()
        {
            if (inner is IAsyncDisposable disposable)
            {
                await disposable.DisposeAsync();
            }
            else
            {
                inner.Dispose();
            }
            closed.TryWrite(true);
        }
    }
}
