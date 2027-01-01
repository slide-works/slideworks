using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-623's wheel on the real app with the real draw: an agent puts the wheel on over MCP, and the presenter window, the
// big screen, the phone remote, a guest's phone and the player on its own are real pages. No test knows which name will
// come, so each compares the screens with each other. A spin is counted by the spin.id its states carry, never by a name.
// The five seconds of a spin pass by moving the pages' clocks and the app's.
public partial class Sw623WheelJourneyTests : AcceptanceTest
{
    private const float PUSH_TIMEOUT = 15_000;

    // Past the spin's five seconds.
    private const int SPIN_OVER_MS = 6000;

    // Past the moment the remote's strip ignores a press after its buttons change.
    private const int PAST_THE_TAP_GUARD_MS = 1000;

    private const string NOT_SPUN = "Not spun yet";

    [TearDown]
    public void PutTheClockBack() => AcceptanceApp.ResetSeams();

    [Test]
    public async Task Presenter_WhenPressingNext_ShouldShowTheSamePickOnEveryScreen()
    {
        var deckId = await CreateDeckAsync("Ben", "Noor", "Ploy", "Mateo");
        await Context.Clock.InstallAsync();
        var spins = new SpinWatch(Page);
        var presenter = await OpenPresenterAsync(deckId);
        var joinUrl = await GoLiveAsync(presenter, deckId);
        var audience = await OpenBigScreenAsync(presenter, deckId);
        await using var guestContext = await LiveDeck.OpenPhoneAsync(Browser);
        await guestContext.Clock.InstallAsync();
        var phone = await guestContext.NewPageAsync();
        await Talks.FollowAsync(phone, joinUrl);
        await Page.BringToFrontAsync();
        var panel = presenter.Wheel;
        var screen = new SlideWheel(audience.Slide(2));
        var now = new SlideWheel(presenter.Now);
        var card = new GuestWheel(phone);

        await Talks.MoveToAsync(presenter, audience, 3, "ArrowRight", 2, PUSH_TIMEOUT);

        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Big).ToHaveTextAsync(NOT_SPUN);
        await Expect(card.State).ToHaveTextAsync(NOT_SPUN, new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Slices).ToHaveCountAsync(4);

        await presenter.PressAsync("ArrowRight");

        await Expect(card.State).ToHaveTextAsync("Spinning…", new() { Timeout = PUSH_TIMEOUT });

        // Reloaded at once: the page has to be back inside the spin's five real seconds.
        await phone.ReloadAsync();

        await Expect(card.State).ToHaveTextAsync("Spinning…", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Chip).ToHaveTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Result).ToContainTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Picked).ToHaveCountAsync(0);
        await Expect(now.Picked).ToHaveCountAsync(0);

        await LandAsync(Context, guestContext);

        await Expect(panel.Chip).ToHaveTextAsync("Landed", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Big).ToHaveTextAsync(AnEntry(), new() { Timeout = PUSH_TIMEOUT });
        var pick = (await panel.Big.TextContentAsync()).ShouldNotBeNull();
        await Expect(screen.Picked).ToHaveTextAsync(pick, new() { Timeout = PUSH_TIMEOUT });
        await Expect(now.Picked).ToHaveTextAsync(pick, new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.State).ToHaveTextAsync(pick, new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Announce).ToHaveTextAsync($"Picked: {pick}");

        await phone.ReloadAsync();

        await Expect(card.State).ToHaveTextAsync(pick, new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Announce).ToHaveTextAsync(string.Empty);
        await Expect(screen.Picked).ToHaveTextAsync(pick);
        spins.Ids.Count.ShouldBe(1, "one press of Next spins once, whatever reloads");
    }

    [Test]
    public async Task Presenter_WhenSpinningAgain_ShouldNeverPickTheSameEntryTwice()
    {
        var deckId = await CreateDeckAsync("Ben", "Noor", "Ploy");
        await Context.Clock.InstallAsync();
        var spins = new SpinWatch(Page);
        var presenter = await OpenPresenterAsync(deckId);
        await GoLiveAsync(presenter, deckId);
        var audience = await OpenBigScreenAsync(presenter, deckId);
        var panel = presenter.Wheel;
        var screen = new SlideWheel(audience.Slide(2));
        var picks = new List<string>();

        async Task LandOnANameAsync()
        {
            await LandAsync(Context);
            await Expect(panel.Big).ToHaveTextAsync(AnEntry(), new() { Timeout = PUSH_TIMEOUT });
            var pick = (await panel.Big.TextContentAsync()).ShouldNotBeNull();
            await Expect(screen.Picked).ToHaveTextAsync(pick, new() { Timeout = PUSH_TIMEOUT });
            picks.Add(pick);
        }

        await Talks.MoveToAsync(presenter, audience, 3, "ArrowRight", 2, PUSH_TIMEOUT);
        await Expect(panel.Chip).ToHaveTextAsync("Ready", new() { Timeout = PUSH_TIMEOUT });
        await presenter.PressAsync("ArrowRight");
        await Expect(panel.Chip).ToHaveTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });

        // Next while it spins moves on, and coming back shows what it landed on.
        await Talks.MoveToAsync(presenter, audience, 3, "ArrowRight", 3, PUSH_TIMEOUT);
        await Talks.MoveToAsync(presenter, audience, 3, "ArrowLeft", 2, PUSH_TIMEOUT);
        await LandOnANameAsync();
        spins.Ids.Count.ShouldBe(1, "moving on and coming back spins nothing");

        await panel.Spin.ClickAsync();
        await Expect(panel.Chip).ToHaveTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await LandOnANameAsync();
        await Expect(panel.Count).ToHaveTextAsync("2 of 3 on the wheel");

        await presenter.PressAsync("w");
        await Expect(panel.Chip).ToHaveTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await LandOnANameAsync();

        await Expect(panel.Chip).ToHaveTextAsync("One left", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Count).ToHaveTextAsync("1 of 3 on the wheel");
        await Expect(panel.Spin).ToBeDisabledAsync();
        picks.ShouldBe(["Ben", "Noor", "Ploy"], ignoreOrder: true);
        spins.Ids.Count.ShouldBe(3);
    }

    [Test]
    public async Task Remote_WhenSpinning_ShouldSpinTheBigScreenOnce()
    {
        var deckId = await CreateDeckAsync("Ben", "Noor", "Ploy", "Mateo");
        await Context.Clock.InstallAsync();
        var presenter = await OpenPresenterAsync(deckId);
        await GoLiveAsync(presenter, deckId);
        var audienceTab = await Context.NewPageAsync();
        var spins = new SpinWatch(audienceTab);
        var audience = await Talks.OpenAudienceAsync(Page, audienceTab, presenter, deckId);
        await using var remoteContext = await OpenOwnersPhoneAsync();
        await remoteContext.Clock.InstallAsync();
        var remote = await remoteContext.NewPageAsync();
        await SignIn.AsAsync(remote, TestUser.Sam);
        var speaker = new SpeakerPage(remote);
        await speaker.GotoAsync(deckId);
        await speaker.IsLiveAsync();
        var strip = new WheelStrip(remote);
        var screen = new SlideWheel(audience.Slide(2));

        await speaker.Next.ClickAsync();
        await Expect(audience.Layer(2)).ToHaveAttributeAsync("data-active", "true", new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Fold).ToContainTextAsync("Wheel · 4 on it", new() { Timeout = PUSH_TIMEOUT });
        // The strip has just appeared, so it still ignores a tap.
        await remote.Clock.RunForAsync(PAST_THE_TAP_GUARD_MS);
        await strip.UnfoldAsync();
        await Expect(strip.Spin).ToBeEnabledAsync();
        await remote.Clock.RunForAsync(PAST_THE_TAP_GUARD_MS);

        await strip.Spin.DblClickAsync();

        await Expect(strip.Fold).ToContainTextAsync("Wheel · Spinning", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Result).ToContainTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Picked).ToHaveCountAsync(0);

        await LandAsync(Context, remoteContext);

        await Expect(screen.Picked).ToHaveTextAsync(AnEntry(), new() { Timeout = PUSH_TIMEOUT });
        var pick = (await screen.Picked.TextContentAsync()).ShouldNotBeNull();
        await Expect(strip.Fold).ToContainTextAsync($"Wheel · {pick}", new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.Wheel.Big).ToHaveTextAsync(pick, new() { Timeout = PUSH_TIMEOUT });
        // A second spin from the double tap would have reached the big screen before the remote's later press does.
        await speaker.Next.ClickAsync();
        await Expect(audience.Layer(3)).ToHaveAttributeAsync("data-active", "true", new() { Timeout = PUSH_TIMEOUT });
        spins.Ids.Count.ShouldBe(1);
    }

    [Test]
    public async Task Owner_WhenRehearsingAlone_ShouldSpinAndThenGoLiveWithAFreshWheel()
    {
        var deckId = await CreateDeckAsync("Ben", "Noor", "Ploy", "Mateo");
        await Context.Clock.InstallAsync();
        await SignIn.AsAsync(Page, TestUser.Sam);
        var asked = new ConcurrentQueue<string>();
        Page.Request += (_, request) =>
        {
            if (request.Url.EndsWith("/spin", StringComparison.Ordinal))
            {
                asked.Enqueue(request.Url);
            }
        };
        var spins = new SpinWatch(Page);
        var player = new PlayerPage(Page);
        await player.GotoAsync(deckId);
        await Expect(player.Layer(1)).ToHaveAttributeAsync("data-active", "true", new() { Timeout = PUSH_TIMEOUT });
        var wheel = new SlideWheel(player.Slide(2));

        await Page.Keyboard.PressAsync("ArrowRight");
        await Expect(player.Layer(2)).ToHaveAttributeAsync("data-active", "true");
        await Expect(wheel.Result).ToContainTextAsync("4 on the wheel");
        await Page.Keyboard.PressAsync("ArrowRight");
        await Expect(wheel.Result).ToContainTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await Expect(wheel.Picked).ToHaveCountAsync(0);
        await LandAsync(Context);
        await Expect(wheel.Picked).ToHaveTextAsync(AnEntry(), new() { Timeout = PUSH_TIMEOUT });
        asked.Count.ShouldBe(1);

        var response = await Page.APIRequest.PostAsync($"/api/decks/{deckId}/live", new APIRequestContextOptions
        {
            Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        });
        response.Status.ShouldBe(200, await response.TextAsync());

        // The rehearsal's pick is gone. The player holds presses until the server has answered its move onto the wheel, so
        // the next press waits for that answer.
        await Expect(wheel.Picked).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(wheel.Result).ToContainTextAsync("4 on the wheel");
        var answered = await Eventually.ReadAsync(() => Task.FromResult(spins.WheelAnswers), count => count > 0);
        answered.ShouldBeGreaterThan(0, "the server never answered the player's move onto the wheel");
        await Expect(player.Layer(2)).ToHaveAttributeAsync("data-active", "true");
        spins.Ids.ShouldBeEmpty();

        // Both from one task of the page, so the server can't answer the first before the second is made.
        await Page.EvaluateAsync(
            """
            () => {
                for (let press = 0; press < 2; press++) {
                    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
                }
            }
            """);

        await Expect(wheel.Result).ToContainTextAsync("Spinning", new() { Timeout = PUSH_TIMEOUT });
        await LandAsync(Context);
        await Expect(wheel.Picked).ToHaveTextAsync(AnEntry(), new() { Timeout = PUSH_TIMEOUT });
        // The spin is drawn from the room's state, which can reach the player before the answer to its own move, and it
        // ignores presses until that answer (C10). The address takes the step once the answer is in.
        await Expect(Page).ToHaveURLAsync(StepOneOfTheWheel());

        await Page.Keyboard.PressAsync("ArrowRight");

        await Expect(player.Layer(3)).ToHaveAttributeAsync("data-active", "true", new() { Timeout = PUSH_TIMEOUT });
        spins.Ids.Count.ShouldBe(1, "two quick presses of Next spin once");
        asked.Count.ShouldBe(1, "a live talk's spin is the hub's, not the player's own");
    }

    [GeneratedRegex("#2\\.1$")]
    private static partial Regex StepOneOfTheWheel();

    [GeneratedRegex("^(Ben|Noor|Ploy|Mateo)$")]
    private static partial Regex AnEntry();

    // Both clocks: the app's, or it refuses the next spin, and each browser's.
    private static async Task LandAsync(params IBrowserContext[] contexts)
    {
        AcceptanceApp.Clock.Advance(TimeSpan.FromMilliseconds(SPIN_OVER_MS));
        foreach (var context in contexts)
        {
            await context.Clock.FastForwardAsync(SPIN_OVER_MS);
        }
    }

    // Sam's deck over MCP: a quote, a wheel of these entries, a quote.
    private static async Task<string> CreateDeckAsync(params string[] entries)
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Who goes first {Guid.NewGuid():N}" });
        var deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
        object quote = new { quote = "Start small.", attribution = "Sam Rivera" };
        object wheel = new { headline = "Who goes first?", entries };
        foreach (var (layout, slots) in new[] { ("quote", quote), ("wheel", wheel), ("quote", quote) })
        {
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = layout, ["slots"] = slots });
        }

        return deckId;
    }

    // The presenter window in the test's own page, not live yet.
    private async Task<PresenterPage> OpenPresenterAsync(string deckId)
    {
        var presenter = await PollJourney.OpenPresenterAsync(Page, deckId);
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync("1 / 3");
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

    // A phone's browser context for the owner's remote.
    private Task<IBrowserContext> OpenOwnersPhoneAsync()
    {
        var options = ContextOptions();
        options.ViewportSize = new ViewportSize { Width = 390, Height = 844 };
        options.IsMobile = true;
        options.HasTouch = true;
        return Browser.NewContextAsync(options);
    }

    // The spins one page has been told of, from the frames of its own hub connection.
    private sealed partial class SpinWatch
    {
        private readonly ConcurrentDictionary<string, bool> _ids = new();
        private int _wheelAnswers;

        public SpinWatch(IPage page)
            => page.WebSocket += (_, socket) => socket.FrameReceived += (_, frame) => Read(frame.Text ?? string.Empty);

        public IReadOnlyCollection<string> Ids => [.. _ids.Keys];

        // The answers to this page's own calls that carried a wheel.
        public int WheelAnswers => Volatile.Read(ref _wheelAnswers);

        // One frame can hold several of SignalR's messages, each ended by its record separator.
        private void Read(string frame)
        {
            foreach (var message in frame.Split('\u001e', StringSplitOptions.RemoveEmptyEntries))
            {
                ReadMessage(message);
            }
        }

        private void ReadMessage(string message)
        {
            // SignalR's message type 3 is the answer to a call.
            if (message.StartsWith("{\"type\":3,", StringComparison.Ordinal) && message.Contains("\"wheel\":{", StringComparison.Ordinal))
            {
                Interlocked.Increment(ref _wheelAnswers);
            }

            foreach (Match match in SpinId().Matches(message))
            {
                _ids[match.Groups[1].Value] = true;
            }
        }

        [GeneratedRegex("\"spin\":\\{\"id\":(\\d+)")]
        private static partial Regex SpinId();
    }
}
