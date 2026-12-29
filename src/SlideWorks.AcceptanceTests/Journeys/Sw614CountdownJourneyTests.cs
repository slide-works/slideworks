using System.Globalization;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-614's countdown on the real app, on the real clock. An agent puts the timers on over MCP; the presenter window, the
// big screen, the phone remote and a guest's phone are real pages. A step waits for what a screen shows, never for a
// number of seconds. Clocks on different screens are read together and may differ by the second they round to.
public partial class Sw614CountdownJourneyTests : AcceptanceTest
{
    private const float PUSH_TIMEOUT = 15_000;

    // Longer than the longest countdown that runs out here (20 s), so only one that never gets to zero runs into it.
    private const float ZERO_TIMEOUT = 60_000;

    private const string UP = "Time’s up";

    [Test]
    public async Task Lab_WhenPausedGivenAMinuteAndResumed_ShouldShowOneTimeOnEveryScreen()
    {
        var deckId = await CreateDeckAsync(Quote(), Timed(new { minutes = 25, label = "Lab 1" }), Quote());
        var presenter = await OpenPresenterAsync(deckId, slides: 3);
        var joinUrl = await GoLiveAsync(presenter, deckId);
        var audience = await OpenBigScreenAsync(presenter, deckId);
        await using var guestContext = await LiveDeck.OpenPhoneAsync(Browser);
        var guest = await JoinAsync(guestContext, joinUrl);
        await using var remoteContext = await OpenOwnersPhoneAsync();
        var remote = await remoteContext.NewPageAsync();
        await SignIn.AsAsync(remote, TestUser.Sam);
        var speaker = new SpeakerPage(remote);
        await speaker.GotoAsync(deckId);
        await speaker.IsLiveAsync();
        await Page.BringToFrontAsync();
        var panel = new CountdownPanel(Page);
        var ring = new SlideCountdown(audience.Slide(2));
        var card = new GuestCountdown(guest);
        var strip = new CountdownStrip(remote);
        ILocator[] clocks =
        [
            panel.Time, ring.Time, GuestCountdown.Time(card.Card), strip.Time,
            new SlideCountdown(presenter.Now).Time, new SlideCountdown(speaker.Now).Time,
        ];

        await Talks.MoveToAsync(presenter, audience, 3, "ArrowRight", 2, PUSH_TIMEOUT);

        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Right).ToHaveTextAsync("Lab 1 · 25 min");
        await Expect(ring.Label).ToHaveTextAsync("Lab 1", new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.Label(card.Card)).ToHaveTextAsync("Lab 1", new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(card.Card)).ToHaveTextAsync("left");
        // The strip ignores a press for a moment after its buttons change, which they do as it appears.
        await Expect(strip.Fold).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        var unfolded = await Eventually.ReadAsync(
            async () =>
            {
                await strip.UnfoldAsync();
                return await strip.Fold.GetAttributeAsync("aria-expanded");
            },
            expanded => expanded == "true");
        unfolded.ShouldBe("true");
        await Expect(strip.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        // Each of the three has started counting, and they count the same.
        foreach (var clock in clocks[..3])
        {
            await Expect(clock).ToHaveTextAsync(UnderTwentyFiveMinutes(), new() { Timeout = PUSH_TIMEOUT });
        }

        await AssertSameTimeAsync(clocks);

        await presenter.PressAsync("c");

        await Expect(panel.Chip).ToHaveTextAsync("Paused", new() { Timeout = PUSH_TIMEOUT });
        await Expect(ring.State).ToHaveTextAsync("paused", new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(card.Card)).ToHaveTextAsync("Paused", new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Chip).ToHaveTextAsync("Paused", new() { Timeout = PUSH_TIMEOUT });
        var paused = await AssertSameTimeAsync(clocks);

        await panel.Add.ClickAsync();

        await Expect(panel.Under).ToHaveTextAsync("of 26 min", new() { Timeout = PUSH_TIMEOUT });
        var added = await AssertSameTimeAsync(clocks, at: paused + 60);
        added.ShouldBeInRange(paused + 59, paused + 61);

        await panel.Start.ClickAsync();

        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await Expect(ring.State).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(card.Card)).ToHaveTextAsync("left", new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        // Under the paused time: it is counting again.
        await Expect(panel.Time).Not.ToHaveTextAsync(TextOf(added), new() { Timeout = PUSH_TIMEOUT });
        await AssertSameTimeAsync(clocks);

        await audience.AudienceMode.Page.ReloadAsync();

        await Expect(ring.Time).ToHaveTextAsync(ClockText(), new() { Timeout = PUSH_TIMEOUT });
        await Expect(ring.Label).ToHaveTextAsync("Lab 1");
        var reloaded = await AssertSameTimeAsync(clocks);
        reloaded.ShouldBeLessThan(added);
        reloaded.ShouldBeGreaterThan(added - 60, "the reload started the countdown again or dropped the added minute");
        // A countdown started again would be of 25 min.
        await Expect(panel.Under).ToHaveTextAsync("of 26 min");
    }

    [Test]
    public async Task MovingOn_WhenASecondTimerWaitsAndReplacesTheFirst_ShouldRunOutOnEveryScreen()
    {
        var deckId = await CreateDeckAsync(
            Quote(),
            Timed(new { minutes = 5, label = "Lab 1" }),
            Quote(),
            Timed(new { seconds = 10, label = "Lab 2" }),
            Quote());
        var presenter = await OpenPresenterAsync(deckId, slides: 5);
        var joinUrl = await GoLiveAsync(presenter, deckId);
        var audience = await OpenBigScreenAsync(presenter, deckId);
        await using var guestContext = await LiveDeck.OpenPhoneAsync(Browser);
        var guest = await JoinAsync(guestContext, joinUrl);
        await Page.BringToFrontAsync();
        var panel = new CountdownPanel(Page);
        var phone = new GuestCountdown(guest);
        var first = new SlideCountdown(audience.Slide(2));
        var second = new SlideCountdown(audience.Slide(4));
        var secondOnPhone = new SlideCountdown(new GuestPage(guest).Slide);
        Task MoveAsync(string key, int to) => Talks.MoveToAsync(presenter, audience, 5, key, to, PUSH_TIMEOUT);

        await MoveAsync("ArrowRight", 2);
        await Expect(first.Label).ToHaveTextAsync("Lab 1", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await Expect(phone.Card).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        // A slide without a timer: no ring on the big screen, the strip on the phone.
        await MoveAsync("ArrowRight", 3);
        await Expect(new SlideCountdown(audience.Slide(3)).Root).ToHaveCountAsync(0);
        await Expect(GuestCountdown.Label(phone.Strip)).ToHaveTextAsync("Lab 1", new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(phone.Strip)).ToHaveTextAsync("left");
        await Expect(phone.Card).ToHaveCountAsync(0);
        await Expect(panel.Right).ToHaveTextAsync("Lab 1 · on slide 2");
        await Expect(panel.Note).ToHaveTextAsync("The room doesn’t see it here");
        await Expect(panel.Replace).ToHaveCountAsync(0);

        // A second timer waits while the first runs.
        await MoveAsync("ArrowRight", 4);
        await Expect(panel.Waiting).ToHaveTextAsync("This slide has its own countdown, 10 s.", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Replace).ToHaveTextAsync("End Lab 1 and start it");
        await Expect(second.Time).ToHaveTextAsync("0:10");

        // Reset from here: the first stands ready at its own slide, and this slide's timer stands at full time on the big
        // screen and on the phone, which has no card or strip.
        await panel.Reset.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Right).ToHaveTextAsync("Lab 2 · 10 s");
        await Expect(phone.Strip).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(phone.Card).ToHaveCountAsync(0);
        await Expect(second.Time).ToHaveTextAsync("0:10");
        await Expect(second.Label).ToHaveTextAsync("Lab 2");
        await Expect(secondOnPhone.Time).ToHaveTextAsync("0:10");
        await Expect(secondOnPhone.Label).ToHaveTextAsync("Lab 2");

        // Back on its own slide the first waits for Start, and is started again.
        await MoveAsync("ArrowLeft", 3);
        await MoveAsync("ArrowLeft", 2);
        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await Expect(first.Time).ToHaveTextAsync("5:00", new() { Timeout = PUSH_TIMEOUT });
        await panel.Start.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await MoveAsync("ArrowRight", 3);
        await MoveAsync("ArrowRight", 4);

        await panel.Replace.ClickAsync();

        await Expect(panel.Right).ToHaveTextAsync("Lab 2 · 10 s", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Replace).ToHaveCountAsync(0);
        await Expect(GuestCountdown.Label(phone.Card)).ToHaveTextAsync("Lab 2", new() { Timeout = PUSH_TIMEOUT });

        await Expect(second.Time).ToHaveTextAsync(UP, new() { Timeout = ZERO_TIMEOUT });
        await Expect(panel.Chip).ToHaveTextAsync(UP, new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Time).ToHaveTextAsync("0:00");
        await Expect(panel.Note).ToHaveTextAsync("The room sees “Time’s up”");
        await Expect(GuestCountdown.Time(phone.Card)).ToHaveTextAsync(UP, new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(phone.Card)).ToHaveTextAsync("Back to Sam Rivera");
        await Expect(secondOnPhone.Time).ToHaveTextAsync(UP, new() { Timeout = PUSH_TIMEOUT });
        await Expect(new SlideCountdown(presenter.Now).Time).ToHaveTextAsync(UP);

        await MoveAsync("ArrowRight", 5);
        await Expect(phone.Card).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(phone.Strip).ToHaveCountAsync(0);
        await Expect(panel.Root).ToHaveCountAsync(0);
    }

    [Test]
    public async Task GoLive_WhenARehearsalsCountdownIsRunning_ShouldKeepItAndCountTheOtherTimersAsNew()
    {
        // 20 s: it is paused before it runs out, and its zero is waited for.
        var deckId = await CreateDeckAsync(
            Quote(),
            Timed(new { seconds = 20, label = "Lab 1" }),
            Quote(),
            Timed(new { minutes = 5, label = "Lab 2" }),
            Quote());
        var presenter = await OpenPresenterAsync(deckId, slides: 5);
        var audience = await OpenBigScreenAsync(presenter, deckId);
        var panel = new CountdownPanel(Page);
        Task MoveAsync(string key, int to) => Talks.MoveToAsync(presenter, audience, 5, key, to, PUSH_TIMEOUT);

        // The rehearsal: the second lab's timer runs and is reset, then the first one is left running.
        await MoveAsync("ArrowRight", 2);
        await MoveAsync("ArrowRight", 3);
        await panel.Reset.ClickAsync();
        await Expect(panel.Root).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await MoveAsync("ArrowRight", 4);
        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await panel.Reset.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await MoveAsync("ArrowLeft", 3);
        await MoveAsync("ArrowLeft", 2);
        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await panel.Start.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await MoveAsync("ArrowRight", 3);
        // Paused under its full length, so a countdown started again would show another time.
        await Expect(panel.Time).Not.ToHaveTextAsync("0:20", new() { Timeout = PUSH_TIMEOUT });
        await panel.Pause.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync("Paused", new() { Timeout = PUSH_TIMEOUT });
        var paused = (await panel.Time.TextContentAsync()).ShouldNotBeNull();

        var joinUrl = await GoLiveAsync(presenter, deckId);
        await using var guestContext = await LiveDeck.OpenPhoneAsync(Browser);
        var guest = await JoinAsync(guestContext, joinUrl);
        await Page.BringToFrontAsync();
        var phone = new GuestCountdown(guest);

        // It goes on: nothing started it again.
        await Expect(panel.Right).ToHaveTextAsync("Lab 1 · on slide 2");
        await Expect(GuestCountdown.Label(phone.Strip)).ToHaveTextAsync("Lab 1", new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(phone.Strip)).ToHaveTextAsync("Paused");
        await Expect(GuestCountdown.Time(phone.Strip)).ToHaveTextAsync(paused);
        await Expect(panel.Chip).ToHaveTextAsync("Paused");
        await Expect(panel.Time).ToHaveTextAsync(paused);
        await panel.Start.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync(UP, new() { Timeout = ZERO_TIMEOUT });
        await Expect(GuestCountdown.Time(phone.Strip)).ToHaveTextAsync(UP, new() { Timeout = PUSH_TIMEOUT });

        // It has run in this talk: once it has ended and its slide comes back, it waits for Start.
        await MoveAsync("ArrowLeft", 2);
        await MoveAsync("ArrowLeft", 1);
        await MoveAsync("ArrowRight", 2);
        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await Expect(new SlideCountdown(audience.Slide(2)).Time).ToHaveTextAsync("0:20", new() { Timeout = PUSH_TIMEOUT });

        // The other lab's timer ran only in the rehearsal, so it counts as new and starts by itself.
        await MoveAsync("ArrowRight", 3);
        await MoveAsync("ArrowRight", 4);
        await Expect(panel.Chip).ToHaveTextAsync("Running", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Right).ToHaveTextAsync("Lab 2 · 5 min");
    }

    [Test]
    public async Task PlayerAlone_WhenTheDeckGoesLive_ShouldStartAgainOnTheServersClock()
    {
        var deckId = await CreateDeckAsync(Quote(), Timed(new { minutes = 5, label = "Lab 1" }), Quote());
        await SignIn.AsAsync(Page, TestUser.Sam);
        var player = new PlayerPage(Page);
        await player.GotoAsync(deckId);
        await Expect(player.Layer(1)).ToHaveAttributeAsync("data-active", "true", new() { Timeout = PUSH_TIMEOUT });
        var ring = new SlideCountdown(player.Slide(2));

        // Alone it counts by itself, and C pauses it.
        await Page.Keyboard.PressAsync("ArrowRight");
        await Expect(ring.Time).ToHaveTextAsync(new Regex("^4:5[0-7]$"), new() { Timeout = PUSH_TIMEOUT });
        await Page.Keyboard.PressAsync("c");
        await Expect(ring.State).ToHaveTextAsync("paused");

        // Looked for from before the POST: the new countdown shows its full length for a few seconds only.
        var restarted = Expect(ring.Time).ToHaveTextAsync(new Regex("^(5:00|4:5[89])$"), new() { Timeout = PUSH_TIMEOUT });
        var response = await Page.APIRequest.PostAsync($"/api/decks/{deckId}/live", new APIRequestContextOptions
        {
            Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        });
        response.Status.ShouldBe(200, await response.TextAsync());
        var joinRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);

        // The server's countdown takes over: running again from the full length.
        await Expect(ring.State).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await restarted;
        await Expect(player.Layer(2)).ToHaveAttributeAsync("data-active", "true");

        await using var guestContext = await LiveDeck.OpenPhoneAsync(Browser);
        var guest = await JoinAsync(guestContext, joinRead.Value.ShouldNotBeNull());
        var card = new GuestCountdown(guest).Card;
        await Expect(GuestCountdown.Label(card)).ToHaveTextAsync("Lab 1", new() { Timeout = PUSH_TIMEOUT });
        await AssertSameTimeAsync([ring.Time, GuestCountdown.Time(card)]);

        // And C now pauses the server's: the phone stops with the big screen.
        await Page.BringToFrontAsync();
        await Page.Keyboard.PressAsync("c");
        await Expect(ring.State).ToHaveTextAsync("paused", new() { Timeout = PUSH_TIMEOUT });
        await Expect(GuestCountdown.State(card)).ToHaveTextAsync("Paused", new() { Timeout = PUSH_TIMEOUT });
        await AssertSameTimeAsync([ring.Time, GuestCountdown.Time(card)]);
    }

    [GeneratedRegex(@"^24:\d\d$")]
    private static partial Regex UnderTwentyFiveMinutes();

    [GeneratedRegex(@"^\d+:\d\d$")]
    private static partial Regex ClockText();

    private static string TextOf(int seconds) => string.Create(CultureInfo.InvariantCulture, $"{seconds / 60}:{seconds % 60:00}");

    // Reads the clocks together until they are within a second of each other (and of {at}, when given), and returns the
    // first one's seconds. A screen the message has not reached yet makes it read again.
    private static async Task<int> AssertSameTimeAsync(ILocator[] clocks, int? at = null)
    {
        async Task<int[]> ReadAsync() => (await Task.WhenAll(clocks.Select(clock => clock.TextContentAsync())))
            .Select(text => text.ShouldNotBeNull().Split(':'))
            .Select(parts => (int.Parse(parts[0], CultureInfo.InvariantCulture) * 60) + int.Parse(parts[1], CultureInfo.InvariantCulture))
            .ToArray();
        bool Same(int[] seconds) => seconds.Max() - seconds.Min() <= 1 && (at is null || Math.Abs(seconds[0] - at.Value) <= 1);

        var read = await Eventually.ReadAsync(ReadAsync, Same);
        Same(read).ShouldBeTrue($"the clocks read {string.Join(", ", read)} seconds, expected within one of {at?.ToString(CultureInfo.InvariantCulture) ?? "each other"}");
        return read[0];
    }

    private static object Quote() => new { layout = "quote", slots = new { quote = "Start small.", attribution = "Sam Rivera" } };

    private static object Timed(object timer) => new
    {
        layout = "bullets",
        slots = new { headline = "Write the check before the agent runs", items = new[] { "Name the check", "Run it first" } },
        timer,
    };

    // Sam's deck over MCP, with these slides.
    private static async Task<string> CreateDeckAsync(params object[] slides)
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Guardrails workshop {Guid.NewGuid():N}" });
        var deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
        foreach (var slide in slides)
        {
            var args = slide.GetType().GetProperties().ToDictionary(p => p.Name, p => p.GetValue(slide));
            args["deck"] = deckId;
            await AgentSeed.CallAsync(agent, "add_slide", args);
        }

        return deckId;
    }

    // The presenter window in the test's own page, not live yet.
    private async Task<PresenterPage> OpenPresenterAsync(string deckId, int slides)
    {
        var presenter = await PollJourney.OpenPresenterAsync(Page, deckId);
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync($"1 / {slides}");
        return presenter;
    }

    private async Task<string> GoLiveAsync(PresenterPage presenter, string deckId)
    {
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);
        return joinRead.Value.ShouldNotBeNull();
    }

    private async Task<PlayerPage> OpenBigScreenAsync(PresenterPage presenter, string deckId)
    {
        var audience = await Talks.OpenAudienceAsync(Page, await Context.NewPageAsync(), presenter, deckId);
        await Page.BringToFrontAsync();
        return audience;
    }

    private static async Task<IPage> JoinAsync(IBrowserContext context, string joinUrl)
    {
        var page = await context.NewPageAsync();
        await Talks.FollowAsync(page, joinUrl);
        return page;
    }

    // A phone's browser context for the owner's remote.
    private Task<IBrowserContext> OpenOwnersPhoneAsync()
    {
        var options = ContextOptions();
        options.ViewportSize = new ViewportSize { Width = 390, Height = 844 };
        options.IsMobile = true;
        options.HasTouch = true;
        return Browser.NewContextAsync(options);
    }
}
