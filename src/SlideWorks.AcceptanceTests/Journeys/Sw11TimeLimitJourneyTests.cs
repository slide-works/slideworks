using System.Diagnostics;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// The time limit on the real app, on the real clock. An agent sets the limit over MCP, Sam presents from the presenter
// window with the audience window beside it, and each guest is its own phone. A step waits for a state on a screen, never
// for a number of seconds, and no countdown is compared with an exact value. A guest who must be in time answers first and
// is checked afterwards. A round that runs out is never closed by hand here.
public class Sw11TimeLimitJourneyTests : AcceptanceTest
{
    private const int FIRST = 2;
    private const int SECOND = 3;

    private const float PUSH_TIMEOUT = 15_000;

    // Longer than any limit here, the ten added seconds included, so only a round that never closes runs into it.
    private const float CLOSE_TIMEOUT = 90_000;

    private static readonly Regex PhoneSeconds = new(@"^\d+\s+s$");
    private static readonly Regex LeftSeconds = new(@"^\d+\s+s left$");

    // How far the app's clock is stepped before a reload: far more than a slow page takes to show what it was sent.
    private static readonly TimeSpan STEP = TimeSpan.FromSeconds(15);

    // The ranking journey steps the clock the whole run shares. Its own round is the only one open then: the journeys
    // run one at a time.
    [TearDown]
    public void ResetSeams() => AcceptanceApp.ResetSeams();

    [Test]
    public async Task Poll_WhenTimeRunsOut_ShouldCloseForEveryone()
    {
        // 10 s, twice the shortest limit: the guest's tap has to reach the server inside it on a slow machine too.
        var talk = await PresentAsync(
            "Timed poll",
            PollSlideOf("How big was your last change?", new { limit = 10 }),
            PollSlideOf("Who reviewed it?", null));
        await using var firstContext = await OpenPhoneContextAsync();
        var first = await JoinAsync(firstContext, talk);
        await using var secondContext = await OpenPhoneContextAsync();
        var second = await JoinAsync(secondContext, talk);
        await using var lateContext = await OpenPhoneContextAsync();
        var late = await JoinAsync(lateContext, talk);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await late.Page.RouteAsync(new Regex(@"/api/join/[^/]+/poll/answer$"), async route =>
        {
            await release.Task;
            await route.ContinueAsync();
        });
        var screen = new PollSlide(talk.Audience.Slide(FIRST));
        var ring = new SlideClock(talk.Audience.AudienceMode.Page);
        var presenterClock = new PresenterClock(Page);

        await MoveToAsync(talk, "ArrowRight", FIRST);
        await new GuestPollCard(first.Page).Option(1).ClickAsync(new() { Timeout = PUSH_TIMEOUT });

        // The third guest taps in time too, but the tap is held on its way until the round has closed.
        var lateCard = new GuestPollCard(late.Page);
        await lateCard.Option(0).ClickAsync();
        await Expect(lateCard.Sending).ToBeVisibleAsync();

        var firstCard = new GuestPollCard(first.Page);
        var secondCard = new GuestPollCard(second.Page);
        await Expect(late.Clock.Late).ToHaveCountAsync(0);
        await Expect(first.Clock.Seconds).ToHaveTextAsync(PhoneSeconds);
        await Expect(second.Clock.Seconds).ToHaveTextAsync(PhoneSeconds);
        await Expect(ring.Ring).ToBeVisibleAsync();
        await Expect(presenterClock.Left).ToHaveTextAsync(LeftSeconds);

        await Expect(talk.Panel.State).ToHaveTextAsync("Closed", new() { Timeout = CLOSE_TIMEOUT });
        release.SetResult();

        await Expect(late.Clock.Late).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Panel.Answered).ToHaveTextAsync("1 answer");
        await Expect(talk.Panel.Count(0)).ToHaveTextAsync("0");
        await Expect(screen.State).ToHaveTextAsync("Closed", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Answered).ToHaveTextAsync("1 answer");
        await Expect(screen.Percent(1)).ToHaveTextAsync("100%");
        await Expect(talk.Panel.Count(1)).ToHaveTextAsync("1");
        await Expect(firstCard.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.OptionYou(1)).ToBeVisibleAsync();
        await Expect(secondCard.NoAnswer).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(secondCard.Option(1)).ToBeDisabledAsync();
        await Expect(first.Clock.Root).ToHaveCountAsync(0);
        await Expect(second.Clock.Root).ToHaveCountAsync(0);
        await Expect(ring.Ring).ToHaveCountAsync(0);
        await Expect(presenterClock.Left).ToHaveCountAsync(0);
        await Expect(presenterClock.Add).ToHaveCountAsync(0);

        // The next poll has no limit. It is open on every screen before the clocks are looked for.
        var untimed = new PollSlide(talk.Audience.Slide(SECOND));
        await MoveToAsync(talk, "ArrowRight", SECOND);
        await Expect(talk.Panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(untimed.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.Question).ToHaveTextAsync("Who reviewed it?", new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.Option(0)).ToBeEnabledAsync();
        await Expect(secondCard.Question).ToHaveTextAsync("Who reviewed it?", new() { Timeout = PUSH_TIMEOUT });
        await Expect(secondCard.Option(0)).ToBeEnabledAsync();
        await Expect(first.Clock.Root).ToHaveCountAsync(0);
        await Expect(second.Clock.Root).ToHaveCountAsync(0);
        await Expect(ring.Ring).ToHaveCountAsync(0);
        await Expect(presenterClock.Left).ToHaveCountAsync(0);
        await Expect(presenterClock.Add).ToHaveCountAsync(0);
    }

    [Test]
    public async Task Ranking_WhenThePresenterAddsTime_ShouldStayOpen()
    {
        // 60 s, set on the slide afterwards: adding time, two reloads and a step of the clock have to fit inside.
        var talk = await PresentAsync(
            "Timed ranking",
            new Dictionary<string, object?>
            {
                ["layout"] = "ranking",
                ["slots"] = new { question = "What should we fix first?", items = new[] { "Flaky tests", "Slow reviews", "Long builds" } },
            },
            null,
            async (agent, deck) => await AgentSeed.CallAsync(agent, "update_poll", new() { ["deck"] = deck, ["slide"] = FIRST, ["limit"] = 60 }));
        await using var context = await OpenPhoneContextAsync();
        var phone = await JoinAsync(context, talk);
        var audiencePage = talk.Audience.AudienceMode.Page;
        var ring = new SlideClock(audiencePage);
        var presenterClock = new PresenterClock(Page);
        var card = new GuestQuestionCard(phone.Page);
        var input = new GuestRankingInput(phone.Page);

        await MoveToAsync(talk, "ArrowRight", FIRST);
        await Expect(presenterClock.Left).ToHaveTextAsync(LeftSeconds, new() { Timeout = PUSH_TIMEOUT });
        var beforeAdd = await presenterClock.ReadSecondsAsync();
        await presenterClock.Add.ClickAsync();

        // The clock only counts down, so a higher number than before the press is the added time.
        (await Eventually.ReadAsync(presenterClock.ReadSecondsAsync, left => left > beforeAdd)).ShouldBeGreaterThan(beforeAdd);
        var added = await Eventually.ReadAsync(phone.Clock.ReadSecondsAsync, left => left > beforeAdd);
        added.ShouldBeGreaterThan(beforeAdd);
        await TestContext.Out.WriteLineAsync($"clock before the added time {beforeAdd}, with it {added}");
        (await Eventually.ReadAsync(ring.ReadSecondsAsync, left => left > beforeAdd)).ShouldBeGreaterThan(beforeAdd);

        // A reload takes the clock up where the app's clock has it, not where the last message left it. Both pages are
        // read before the one step of the clock, so it doesn't matter what either is sent between the step and its reload.
        // The phone goes first: another page's reload can leave the server a fresh state, which would hide a stale one.
        var ringBefore = await ring.ReadSecondsAsync();
        var phoneBefore = await phone.Clock.ReadSecondsAsync();
        var took = Stopwatch.StartNew();
        AcceptanceApp.Clock.Advance(STEP);
        await AssertReloadShowsTheSteppedClockAsync(phone.Page, phone.Clock.ReadSecondsAsync, phoneBefore, took);
        await AssertReloadShowsTheSteppedClockAsync(audiencePage, ring.ReadSecondsAsync, ringBefore, took);

        // The last item fills itself in. Nothing is sent until Send.
        await input.Items.Nth(0).ClickAsync(new() { Timeout = PUSH_TIMEOUT });
        await input.Items.Nth(1).ClickAsync();
        await Expect(card.Send).ToBeEnabledAsync();

        // 6 s or less left of 60 + 10 means a round that had ignored the added time would have closed seconds ago.
        await Expect(phone.Clock.Seconds).ToHaveTextAsync(new Regex(@"^[1-6]\s+s$"), new() { Timeout = CLOSE_TIMEOUT });
        await card.Send.ClickAsync();

        await Expect(talk.Panel.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Panel.State).ToHaveTextAsync("Closed", new() { Timeout = CLOSE_TIMEOUT });
        await Expect(talk.Panel.Answered).ToHaveTextAsync("1 answer");
        await Expect(new QuestionSlide(talk.Audience.Slide(FIRST)).Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(phone.Clock.Root).ToHaveCountAsync(0);
        await Expect(ring.Ring).ToHaveCountAsync(0);
    }

    [Test]
    public async Task OpenText_WhenTimeRunsOutWhileTyping_ShouldKeepTheText()
    {
        const string SENT = "Long meetings with no agenda.";
        const string TYPED = "Reviews that wait a week";

        // 10 s, twice the shortest limit: one guest sends and another types before it ends, on a slow machine too.
        var talk = await PresentAsync(
            "Timed open text",
            new Dictionary<string, object?> { ["layout"] = "open-text", ["slots"] = new { question = "What should we stop doing?", limit = 10 } },
            null);
        await using var senderContext = await OpenPhoneContextAsync();
        var sender = await JoinAsync(senderContext, talk);
        await using var typistContext = await OpenPhoneContextAsync();
        var typist = await JoinAsync(typistContext, talk);
        var sending = new GuestAnswerCard(sender.Page);
        var typing = new GuestAnswerCard(typist.Page);
        var wall = new OpenTextSlide(talk.Audience.Slide(FIRST));
        var ring = new SlideClock(talk.Audience.AudienceMode.Page);
        var presenterClock = new PresenterClock(Page);
        var panel = new OpenResponsePanel(Page);

        await MoveToAsync(talk, "ArrowRight", FIRST);
        await sending.Box.FillAsync(SENT, new() { Timeout = PUSH_TIMEOUT });
        await sending.Submit.ClickAsync();
        await typing.Box.FillAsync(TYPED, new() { Timeout = PUSH_TIMEOUT });

        await Expect(typing.Submit).ToBeEnabledAsync();
        await Expect(typist.Clock.Seconds).ToHaveTextAsync(PhoneSeconds);
        await Expect(ring.Ring).ToBeVisibleAsync();
        await Expect(presenterClock.Left).ToHaveTextAsync(LeftSeconds);
        await Expect(sending.Mine).ToHaveTextAsync(SENT);

        await Expect(panel.Phase).ToHaveTextAsync("Closed", new() { Timeout = CLOSE_TIMEOUT });

        await Expect(typing.Submit).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(typing.Box).ToHaveCountAsync(0);
        await Expect(typing.Card).ToContainTextAsync(TYPED);
        await Expect(typing.Error).ToHaveTextAsync("Your answer wasn’t sent.");
        await Expect(typing.Mine).ToHaveCountAsync(0);
        await Expect(sending.Mine).ToHaveTextAsync(SENT);
        await Expect(sending.Error).ToHaveCountAsync(0);
        await Expect(wall.Text).ToHaveTextAsync([SENT], new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Guests).ToHaveTextAsync("1 guest submitted");
        await Expect(typist.Clock.Root).ToHaveCountAsync(0);
        await Expect(ring.Ring).ToHaveCountAsync(0);
        await Expect(presenterClock.Left).ToHaveCountAsync(0);
    }

    // Reloads a page whose clock showed {before} when {took} started, just ahead of the step. It then shows the step taken
    // off, and no more gone than the time since (rounded up, with one more for each reading's rounding).
    private static async Task AssertReloadShowsTheSteppedClockAsync(IPage page, Func<Task<int>> read, int before, Stopwatch took)
    {
        await page.ReloadAsync();

        var after = await read();
        await TestContext.Out.WriteLineAsync($"clock before the step {before}, after the reload {after}, {took.Elapsed.TotalSeconds:0.0} s on");
        var expected = before - (int)STEP.TotalSeconds;
        after.ShouldBeLessThanOrEqualTo(expected, "the reloaded clock is behind the app's clock");
        after.ShouldBeGreaterThanOrEqualTo(expected - (int)Math.Ceiling(took.Elapsed.TotalSeconds) - 2, "the clock lost time in a reload");
    }

    private static Dictionary<string, object?> PollSlideOf(string question, object? poll)
    {
        var slide = new Dictionary<string, object?>
        {
            ["layout"] = "poll",
            ["slots"] = new { question, options = new[] { "A few lines", "A few files", "A whole feature" } },
        };
        if (poll is not null)
        {
            slide["poll"] = poll;
        }

        return slide;
    }

    // Sam's deck over MCP: a join slide, the slide under test, a second one if given and a quote. Then Sam goes live and
    // the audience window opens. The presenter is on slide 1 when this returns.
    private async Task<Talk> PresentAsync(
        string title,
        Dictionary<string, object?> first,
        Dictionary<string, object?>? second,
        Func<ModelContextProtocol.Client.McpClient, string, Task>? then = null)
    {
        var quote = new Dictionary<string, object?> { ["layout"] = "quote", ["slots"] = new { quote = "Start small.", attribution = "Sam Rivera" } };
        Dictionary<string, object?>?[] slides = [new() { ["layout"] = "join", ["slots"] = new { } }, first, second, quote];
        string deckId;
        await using (var agent = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
            deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
            foreach (var slide in slides.OfType<Dictionary<string, object?>>())
            {
                await AgentSeed.CallAsync(agent, "add_slide", new(slide) { ["deck"] = deckId });
            }

            if (then is not null)
            {
                await then(agent, deckId);
            }
        }

        var count = slides.OfType<Dictionary<string, object?>>().Count();
        var presenter = await PollJourney.OpenPresenterAsync(Page, deckId);
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync($"1 / {count}");
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);

        var audienceTab = await Context.NewPageAsync();
        var audience = await Talks.OpenAudienceAsync(Page, audienceTab, presenter, deckId);
        await Page.BringToFrontAsync();
        return new Talk(presenter, audience, new PollPanel(Page), count, joinRead.Value.ShouldNotBeNull());
    }

    private static async Task MoveToAsync(Talk talk, string key, int to) =>
        await Talks.MoveToAsync(talk.Presenter, talk.Audience, talk.Slides, key, to, PUSH_TIMEOUT);

    private Task<IBrowserContext> OpenPhoneContextAsync() => Browser.NewContextAsync(new BrowserNewContextOptions
    {
        ViewportSize = new ViewportSize { Width = 360, Height = 740 },
    });

    private async Task<Phone> JoinAsync(IBrowserContext context, Talk talk)
    {
        var page = await context.NewPageAsync();
        var guest = await Talks.FollowAsync(page, talk.JoinUrl);
        await Expect(guest.ActivityWaiting).ToBeVisibleAsync();
        return new Phone(page, new GuestClock(page));
    }

    private sealed record Talk(PresenterPage Presenter, PlayerPage Audience, PollPanel Panel, int Slides, string JoinUrl);

    private sealed record Phone(IPage Page, GuestClock Clock);
}
