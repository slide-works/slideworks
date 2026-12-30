using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Realtime;

// The countdown and the slide's timer as guests' phones get them (SW-614 C2, C3, C8): PresentingSeed's three slides with
// timers written to the slides' rows (no tool sets one here), gone live, and SW-4's registry stood in by
// SettablePresentations, so a test sets the countdown it needs and tells the observers. Sam owns every deck.
[TestFixture]
[CancelAfter(60000)]
public class AudienceCountdownTests : PollTestFixture
{
    private const long LIMIT = 300_000;
    private const long LEFT = 200_000;
    private const long WARN = 60_000;
    private const string LAB = """{"seconds":300,"label":"Lab 1","start":"onArrival","chime":true}""";
    private const string SECRET = "Second lab, not shown yet";
    private const string SECRET_TIMER = """{"seconds":240,"label":"Second lab, not shown yet","start":"manual","chime":true}""";

    private readonly SlowStep _beforeHubAnswer = new();
    private readonly SlowStep _beforeRestAnswer = new();

    protected override void ConfigurePollServices(IServiceCollection services) => services
        .Decorate<IReadingIn>((_, inner) => new SlowReadingIn(inner, _beforeHubAnswer))
        .Decorate<IJoinUrls>((_, inner) => new SlowJoinUrls(inner, _beforeRestAnswer));

    [Test]
    public async Task Publish_WhenCountdownRunsOnTheSlideOnScreen_ShouldSendHereAndAClock()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 1, Running(deck.Keys[0], LEFT));

        var countdown = state.GetProperty("countdown");
        AssertMatches(countdown, "runningHere");
        countdown.GetProperty("here").GetBoolean().ShouldBeTrue();
        countdown.GetProperty("state").GetString().ShouldBe("running");
        countdown.GetProperty("limitMs").GetInt64().ShouldBe(LIMIT);
        countdown.GetProperty("warnMs").GetInt64().ShouldBe(WARN);
        countdown.GetProperty("label").GetString().ShouldBe("Lab 1");
        countdown.GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now);
        countdown.GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(Now + LEFT);
        countdown.TryGetProperty("leftMs", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Publish_WhenCountdownRunsOnAnotherSlide_ShouldSendNotHereAndItsClock()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 2, Running(deck.Keys[0], LEFT));

        var countdown = state.GetProperty("countdown");
        countdown.GetProperty("here").GetBoolean().ShouldBeFalse();
        countdown.GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(Now + LEFT);
    }

    [Test]
    public async Task Publish_WhenCountdownIsReadyOnTheSlideOnScreen_ShouldSendItWithTheTimeLeft()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 1, Waiting(deck.Keys[0], CountdownState.Ready, LIMIT));

        var countdown = state.GetProperty("countdown");
        AssertMatches(countdown, "readyHere");
        countdown.GetProperty("here").GetBoolean().ShouldBeTrue();
        countdown.GetProperty("leftMs").GetInt64().ShouldBe(LIMIT);
        countdown.TryGetProperty("clock", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Publish_WhenCountdownIsReadyElsewhereAndTheSlideOnScreenHasNoTimer_ShouldLeaveItOff()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 2, Waiting(deck.Keys[0], CountdownState.Ready, LIMIT));

        state.TryGetProperty("countdown", out _).ShouldBeFalse(state.GetRawText());
    }

    // The phone's ring on this slide stands at the full time, as the big screen's does; with no countdown it would go away.
    [Test]
    public async Task Messages_WhenCountdownIsReadyElsewhereAndTheSlideOnScreenHasATimer_ShouldSendItWithoutItsLabel()
    {
        var deck = await LiveDeckAsync(second: """{"seconds":240,"label":"Lab 2","start":"manual","chime":false}""");
        await using var guest = await JoinedAsync(deck);

        var pushed = await PublishAsync(guest, deck, 2, Waiting(deck.Keys[0], CountdownState.Ready, LIMIT));
        await using var late = await GuestClient.ConnectAsync(Factory);
        var joined = await late.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
        var page = await JoinPageAsync(deck);

        foreach (var message in new[] { pushed, joined, page })
        {
            var countdown = message.GetProperty("countdown");
            countdown.EnumerateObject().Select(p => p.Name).ShouldBe(["here", "state", "limitMs", "warnMs", "leftMs"], ignoreOrder: true);
            countdown.GetProperty("here").GetBoolean().ShouldBeFalse();
            countdown.GetProperty("state").GetString().ShouldBe("ready");
            countdown.GetProperty("limitMs").GetInt64().ShouldBe(LIMIT);
            countdown.GetProperty("warnMs").GetInt64().ShouldBe(WARN);
            countdown.GetProperty("leftMs").GetInt64().ShouldBe(LIMIT);
            message.GetProperty("current").GetProperty("timer").GetProperty("label").GetString().ShouldBe("Lab 2");
            message.GetRawText().ShouldNotContain("Lab 1");
        }
    }

    [Test]
    public async Task Publish_WhenCountdownIsPaused_ShouldSendTheTimeLeft()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 2, Waiting(deck.Keys[0], CountdownState.Paused, LEFT));

        var countdown = state.GetProperty("countdown");
        AssertMatches(countdown, "pausedElsewhere");
        countdown.GetProperty("state").GetString().ShouldBe("paused");
        countdown.GetProperty("leftMs").GetInt64().ShouldBe(LEFT);
        countdown.TryGetProperty("clock", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Publish_WhenCountdownIsUp_ShouldSendARunningClockWithNoTimeLeft()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 2, Running(deck.Keys[0], 0));

        var countdown = state.GetProperty("countdown");
        AssertMatches(countdown, "upElsewhere");
        countdown.GetProperty("state").GetString().ShouldBe("running");
        countdown.GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(Now);
    }

    [Test]
    public async Task Publish_WhenThereIsNoCountdown_ShouldLeaveItOff()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 1, countdown: null);

        state.TryGetProperty("countdown", out _).ShouldBeFalse(state.GetRawText());
    }

    [Test]
    public async Task Publish_WhenSlideHasATimer_ShouldSendItsLimitWarnAndLabelOnly()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 1, countdown: null);

        var timer = state.GetProperty("current").GetProperty("timer");
        JsonShape.AssertMatches(timer, Sample("audienceTimer"), "countdown.json audienceTimer", ScreenShapes.Countdown);
        timer.GetProperty("limitMs").GetInt32().ShouldBe((int)LIMIT);
        timer.GetProperty("warnMs").GetInt32().ShouldBe((int)WARN);
        timer.GetProperty("label").GetString().ShouldBe("Lab 1");
    }

    [Test]
    public async Task Publish_WhenNoTimer_ShouldLeaveTheFieldsOff()
    {
        var deck = await LiveDeckAsync(first: null, second: null);
        await using var guest = await JoinedAsync(deck);

        var state = await PublishAsync(guest, deck, 1, countdown: null);

        using var contract = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "audience-events.json")));
        JsonShape.AssertMatches(state, contract.RootElement.GetProperty("audienceState"), "audience-events.json audienceState", ScreenShapes.AudienceState);
        state.TryGetProperty("countdown", out _).ShouldBeFalse();
        state.GetProperty("current").TryGetProperty("timer", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Publish_WhenTimerSlideIsReadTranslated_ShouldKeepTheHeadlineAsTheTimersLabel()
    {
        var deck = await LiveDeckAsync();
        await StoreAsync(deck.Id, 1, LAB, "timer", """{"headline":"Build the check"}""");
        var rows = new TranslationRowSeed(Factory.Services);
        await rows.SettingsAsync(deck.Id, true, "en", "th");
        await rows.LinesAsync(deck.Id, 1, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = new Dictionary<string, (string Text, string From)> { ["/headline"] = ("สร้างการตรวจสอบ", "Build the check") },
        });
        await RefreshAudienceAsync(deck.Id);
        await using var guest = await JoinedAsync(deck);
        await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, "th");

        var state = await PublishAsync(guest, deck, 1, countdown: null);

        state.GetProperty("current").GetProperty("slots").GetProperty("headline").GetString().ShouldBe("สร้างการตรวจสอบ");
        state.GetProperty("current").GetProperty("timer").GetProperty("label").GetString().ShouldBe("Build the check");
    }

    [Test]
    public async Task Publish_WhenTheDeckIsBlack_ShouldStillSendTheCountdown()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        var state = SettablePresentations.At(deck.Id, 1, black: true) with { Countdown = Running(deck.Keys[0], LEFT) };

        var pushed = await TellAsync(guest, state);

        pushed.GetProperty("current").GetProperty("black").GetBoolean().ShouldBeTrue();
        pushed.GetProperty("countdown").GetProperty("here").GetBoolean().ShouldBeTrue();
    }

    // The presenter's position is still 3, past the end, so the last slide left is shown.
    [Test]
    public async Task Publish_WhenTheCountdownsSlideWasDeleted_ShouldSendItAsElsewhere()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        await DeleteSlideAsync(deck.Id, 3);

        var state = await PublishAsync(guest, deck, 3, Running(deck.Keys[2], LEFT));

        state.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(2);
        state.GetProperty("countdown").GetProperty("here").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Join_WhenTheSessionEndedWhileACountdownRan_ShouldSendNoCountdown()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        await PublishAsync(guest, deck, 1, Running(deck.Keys[0], LEFT));

        var ended = await Client.DeleteAsync($"/api/decks/{deck.Id}/live");
        ended.IsSuccessStatusCode.ShouldBeTrue(await ended.Content.ReadAsStringAsync());
        var page = await JoinPageAsync(deck);

        page.GetProperty("phase").GetString().ShouldNotBe("live");
        page.TryGetProperty("countdown", out _).ShouldBeFalse(page.GetRawText());
    }

    // The first publish has read the countdown running when the pause arrives; the second waits for the feed's lock.
    [Test]
    public async Task Publish_WhenTheCountdownChangesWhileAPublishRuns_ShouldSendTheNewerStateWithTheHigherSeq()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        var running = SettablePresentations.At(deck.Id, 1) with { Countdown = Running(deck.Keys[0], LEFT) };
        var paused = SettablePresentations.At(deck.Id, 1, seq: 2) with { Countdown = Waiting(deck.Keys[0], CountdownState.Paused, LEFT) };
        var second = Task.CompletedTask;
        Presentations.Set(running);
        Presentations.AfterNextGet(_ =>
        {
            Presentations.Set(paused);
            second = NotifyAsync(paused);
            return Task.CompletedTask;
        });

        await NotifyAsync(running);
        await second;
        var older = await NextStateAsync(guest);
        var newer = await NextStateAsync(guest);

        older.GetProperty("countdown").GetProperty("state").GetString().ShouldBe("running");
        newer.GetProperty("countdown").GetProperty("state").GetString().ShouldBe("paused");
        newer.GetProperty("seq").GetInt64().ShouldBeGreaterThan(older.GetProperty("seq").GetInt64());
    }

    // SetLanguage and the relay answer from the cached state with no later restamp of their own; the hub's join and the
    // join page restamp once more.
    [Test]
    public async Task Join_WhenStateWasCachedAMinuteAgo_ShouldRestampNow()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        await PublishAsync(guest, deck, 1, Running(deck.Keys[0], LEFT));
        var closesAt = Now + LEFT;
        Clock.Advance(TimeSpan.FromMinutes(1));

        var relayed = await Factory.Services.GetRequiredService<IAudienceRelay>().CurrentAsync(deck.Id, null);
        var picked = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, "en");
        await using var late = await GuestClient.ConnectAsync(Factory);
        var joined = await late.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
        var page = await JoinPageAsync(deck);

        relayed!.Countdown!.Clock!.Now.ShouldBe(Now);
        relayed.Countdown.Clock.ClosesAt.ShouldBe(closesAt);
        foreach (var state in new[] { picked, joined, page })
        {
            state.GetProperty("countdown").GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now, state.GetRawText());
            state.GetProperty("countdown").GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(closesAt);
        }
    }

    [Test]
    public async Task Publish_WhenASecondLanguageIsInUse_ShouldRestampBothStates()
    {
        var deck = await LiveDeckAsync();
        await using var english = await JoinedAsync(deck);
        await using var korean = await JoinedAsync(deck);
        await korean.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, "ko");
        var countdown = Running(deck.Keys[0], LEFT);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var first = await PublishAsync(english, deck, 1, countdown);
        var second = await NextStateAsync(korean);

        second.GetProperty("language").GetProperty("code").GetString().ShouldBe("ko");
        foreach (var state in new[] { first, second })
        {
            state.GetProperty("countdown").GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now);
        }
    }

    [Test]
    public async Task Join_WhenAReadBeforeTheHubsAnswerWasSlow_ShouldRestampAtTheSend()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        await PublishAsync(guest, deck, 1, Running(deck.Keys[0], LEFT));
        var before = Now;
        await using var late = await GuestClient.ConnectAsync(Factory);
        _beforeHubAnswer.Arm(() => Clock.Advance(TimeSpan.FromSeconds(5)));

        var joined = await late.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);

        Now.ShouldBe(before + 5000);
        joined.GetProperty("countdown").GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now);
    }

    [Test]
    public async Task Join_WhenAReadBeforeTheJoinPagesAnswerWasSlow_ShouldRestampAtTheSend()
    {
        var deck = await LiveDeckAsync();
        await using var guest = await JoinedAsync(deck);
        await PublishAsync(guest, deck, 1, Running(deck.Keys[0], LEFT));
        var before = Now;
        _beforeRestAnswer.Arm(() => Clock.Advance(TimeSpan.FromSeconds(5)));

        var page = await JoinPageAsync(deck);

        Now.ShouldBe(before + 5000);
        page.GetProperty("countdown").GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now);
    }

    [Test]
    public async Task Messages_WhenSlidesHaveTimers_ShouldNeverCarryWhatIsKeptFromGuests()
    {
        var deck = await LiveDeckAsync(second: SECRET_TIMER);
        await using var guest = await JoinedAsync(deck);
        var secret = Waiting(deck.Keys[1], CountdownState.Ready, LIMIT) with { Label = SECRET, SoundBlocked = true };

        var elsewhere = await PublishAsync(guest, deck, 1, secret);
        var cached = await JoinPageAsync(deck);
        await using var reconnect = await GuestClient.ConnectAsync(Factory);
        var rejoined = await reconnect.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
        var picked = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, "en");
        var running = await PublishAsync(guest, deck, 1, Running(deck.Keys[0], LEFT) with { SoundBlocked = true });
        var runningPage = await JoinPageAsync(deck);
        var runningJoin = await reconnect.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
        var runningPicked = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, "en");

        // Slide 1 has its own timer, so the other slide's ready countdown goes, without its label.
        foreach (var message in new[] { elsewhere, cached, rejoined, picked })
        {
            message.GetProperty("countdown").GetProperty("here").GetBoolean().ShouldBeFalse(message.GetRawText());
            message.GetProperty("countdown").TryGetProperty("label", out _).ShouldBeFalse(message.GetRawText());
            message.GetRawText().ShouldNotContain(SECRET);
        }
        foreach (var message in new[] { elsewhere, cached, rejoined, picked, running, runningPage, runningJoin, runningPicked })
        {
            var text = message.GetRawText();
            foreach (var kept in new[] { deck.Keys[0], deck.Keys[1], "chime", "setMs", "soundBlocked", "onArrival", "manual", "\"start\"", "\"key\"" })
            {
                text.ShouldNotContain(kept, Case.Insensitive);
            }
        }
    }

    // A state cached by the server before the field existed reads with no countdown and restamps as it did.
    [Test]
    public async Task Restamp_WhenTheStateHasNoCountdownField_ShouldLeaveItWithout()
    {
        using var contract = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "audience-events.json")));
        var old = contract.RootElement.GetProperty("audienceState").Deserialize<AudienceState>(JsonSerializerOptions.Web)!;

        var restamped = AudienceCountdowns.Restamp(old, Clock.GetUtcNow());

        restamped.Countdown.ShouldBeNull();
    }

    [Test]
    public void Restamp_WhenTheCountdownHasNoClock_ShouldReturnItAsItIs()
    {
        var paused = new AudienceCountdown(true, CountdownState.Paused, LIMIT, WARN, "Lab 1", LeftMs: LEFT);
        var state = new AudienceState("deck", 1, AudiencePhase.Live, null, 1, null, null, null, paused);

        var restamped = AudienceCountdowns.Restamp(state, Clock.GetUtcNow().AddMinutes(1));

        restamped.Countdown.ShouldBeSameAs(paused);
    }

    private long Now => Clock.GetUtcNow().ToUnixTimeMilliseconds();

    // As A1's registry sends it, with a clock a minute old so that only a restamp makes its now right.
    private PresentationCountdown Running(string key, long leftMs)
        => new(key, CountdownState.Running, LIMIT, LIMIT, WARN, "Lab 1", true, new RoundClock(Now + leftMs, (int)LIMIT, Now - 60_000));

    private static PresentationCountdown Waiting(string key, CountdownState state, long leftMs)
        => new(key, state, LIMIT, LIMIT, WARN, "Lab 1", true, LeftMs: leftMs);

    private static JsonElement Sample(string name)
    {
        using var contract = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "countdown.json")));
        return contract.RootElement.GetProperty(name).Clone();
    }

    private static void AssertMatches(JsonElement countdown, string name)
        => JsonShape.AssertMatches(countdown, Sample("audience").GetProperty(name), $"countdown.json audience.{name}", ScreenShapes.Countdown);

    // PresentingSeed's deck with these timers on slides 1 and 2, gone live with the presenter on slide 1.
    private async Task<LiveDeck> LiveDeckAsync(string? first = LAB, string? second = null)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        var keys = new[] { await StoreAsync(deck, 1, first), await StoreAsync(deck, 2, second), await StoreAsync(deck, 3, null) };
        Presentations.Set(SettablePresentations.At(deck, 1));
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        var code = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
        return new LiveDeck(deck, code, keys);
    }

    private async Task<string> StoreAsync(string deck, int slide, string? timerJson, string? layout = null, string? slotsJson = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == slide - 1);
        row.TimerJson = timerJson;
        row.Layout = layout ?? row.Layout;
        row.SlotsJson = slotsJson ?? row.SlotsJson;
        await db.SaveChangesAsync();
        return row.Id.ToString("N");
    }

    private async Task DeleteSlideAsync(string deck, int slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == slide - 1);
        row.DeletedAt = Clock.GetUtcNow();
        await db.SaveChangesAsync();
    }

    private async Task<GuestClient> JoinedAsync(LiveDeck deck)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
        return guest;
    }

    private Task<JsonElement> PublishAsync(GuestClient guest, LiveDeck deck, int slide, PresentationCountdown? countdown)
        => TellAsync(guest, SettablePresentations.At(deck.Id, slide) with { Countdown = countdown });

    private async Task<JsonElement> TellAsync(GuestClient guest, PresentationState state)
    {
        Presentations.Set(state);
        await NotifyAsync(state);
        return await NextStateAsync(guest);
    }

    // What SW-4's registry does after an accepted change.
    private async Task NotifyAsync(PresentationState state)
    {
        foreach (var observer in Factory.Services.GetServices<IPresentationObserver>())
        {
            await observer.OnChangedAsync(state);
        }
    }

    private static async Task<JsonElement> NextStateAsync(GuestClient guest)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            if (frame.GetProperty("type").GetString() == "audienceState")
            {
                return frame;
            }
        }
    }

    private async Task<JsonElement> JoinPageAsync(LiveDeck deck)
        => (await Client.GetFromJsonAsync<JsonElement>($"/api/join/{deck.Code}")).GetProperty("state");

    private sealed record LiveDeck(string Id, string Code, string[] Keys);

    // A step that runs once, inside the next call that reaches it.
    private sealed class SlowStep
    {
        private Action? _step;

        public void Arm(Action step) => Interlocked.Exchange(ref _step, step);

        public void Run() => Interlocked.Exchange(ref _step, null)?.Invoke();
    }

    // The hub's join marks Reading in after its last read and before it answers.
    private sealed class SlowReadingIn(IReadingIn inner, SlowStep step) : IReadingIn
    {
        public void Changed(string deckId)
        {
            step.Run();
            inner.Changed(deckId);
        }

        public Task<IReadOnlyList<ReadingInCount>?> CurrentAsync(string deckId) => inner.CurrentAsync(deckId);
    }

    // The join page reads the join host after the relay's state and before it answers.
    private sealed class SlowJoinUrls(IJoinUrls inner, SlowStep step) : IJoinUrls
    {
        public string JoinUrl(string code) => inner.JoinUrl(code);

        public string KeypadUrl() => inner.KeypadUrl();

        public string HostLabel()
        {
            step.Run();
            return inner.HostLabel();
        }
    }
}
