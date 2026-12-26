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
    private const float CLOSE_TIMEOUT = 45_000;

    private static readonly Regex PhoneSeconds = new(@"^\d+\s+s$");
    private static readonly Regex LeftSeconds = new(@"^\d+\s+s left$");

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
        var screen = new PollSlide(talk.Audience.Slide(FIRST));
        var ring = new SlideClock(talk.Audience.AudienceMode.Page);
        var presenterClock = new PresenterClock(Page);

        await MoveToAsync(talk, "ArrowRight", FIRST);
        await new GuestPollCard(first.Page).Option(1).ClickAsync(new() { Timeout = PUSH_TIMEOUT });

        var firstCard = new GuestPollCard(first.Page);
        var secondCard = new GuestPollCard(second.Page);
        await Expect(first.Clock.Seconds).ToHaveTextAsync(PhoneSeconds);
        await Expect(second.Clock.Seconds).ToHaveTextAsync(PhoneSeconds);
        await Expect(ring.Ring).ToBeVisibleAsync();
        await Expect(presenterClock.Left).ToHaveTextAsync(LeftSeconds);

        await Expect(talk.Panel.State).ToHaveTextAsync("Closed", new() { Timeout = CLOSE_TIMEOUT });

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
        // 20 s, set on the slide afterwards: adding time and reloading two pages have to fit inside the round.
        var talk = await PresentAsync(
            "Timed ranking",
            new Dictionary<string, object?>
            {
                ["layout"] = "ranking",
                ["slots"] = new { question = "What should we fix first?", items = new[] { "Flaky tests", "Slow reviews", "Long builds" } },
            },
            null,
            async (agent, deck) => await AgentSeed.CallAsync(agent, "update_poll", new() { ["deck"] = deck, ["slide"] = FIRST, ["limit"] = 20 }));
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

        // A reload takes the clock up where it is: not from the start again, and not short of the time that passed. It
        // is only tried once the clock has visibly run, so a clock that starts again reads higher than before.
        await AssertReloadKeepsTheClockAsync(phone.Page, phone.Clock.ReadSecondsAsync, added);
        await AssertReloadKeepsTheClockAsync(audiencePage, ring.ReadSecondsAsync, added);

        // The last item fills itself in. Nothing is sent until Send.
        await input.Items.Nth(0).ClickAsync(new() { Timeout = PUSH_TIMEOUT });
        await input.Items.Nth(1).ClickAsync();
        await Expect(card.Send).ToBeEnabledAsync();

        // Under 10 s left of 20 + 10 means the first 20 are over.
        await Expect(phone.Clock.Seconds).ToHaveTextAsync(new Regex(@"^\d\s+s$"), new() { Timeout = CLOSE_TIMEOUT });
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
        var sending = new AnswerCard(sender.Page);
        var typing = new AnswerCard(typist.Page);
        var slide = talk.Audience.Slide(FIRST);
        var ring = new SlideClock(talk.Audience.AudienceMode.Page);
        var presenterClock = new PresenterClock(Page);
        var panel = Page.GetByTestId("open-response-panel");

        await MoveToAsync(talk, "ArrowRight", FIRST);
        await sending.Box.FillAsync(SENT, new() { Timeout = PUSH_TIMEOUT });
        await sending.Submit.ClickAsync();
        await typing.Box.FillAsync(TYPED, new() { Timeout = PUSH_TIMEOUT });

        await Expect(typing.Submit).ToBeEnabledAsync();
        await Expect(typist.Clock.Seconds).ToHaveTextAsync(PhoneSeconds);
        await Expect(ring.Ring).ToBeVisibleAsync();
        await Expect(presenterClock.Left).ToHaveTextAsync(LeftSeconds);
        await Expect(sending.Mine).ToHaveTextAsync(SENT);

        await Expect(panel.GetByTestId("open-response-phase")).ToHaveTextAsync("Closed", new() { Timeout = CLOSE_TIMEOUT });

        await Expect(typing.Submit).ToBeDisabledAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(typing.Box).ToHaveValueAsync(TYPED);
        await Expect(typing.Error).ToHaveTextAsync("Your answer wasn’t sent.");
        await Expect(typing.Mine).ToHaveCountAsync(0);
        await Expect(sending.Mine).ToHaveTextAsync(SENT);
        await Expect(sending.Error).ToHaveCountAsync(0);
        await Expect(slide.GetByTestId("open-text-text")).ToHaveTextAsync([SENT], new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.GetByTestId("open-response-guests")).ToHaveTextAsync("1 guest submitted");
        await Expect(typist.Clock.Root).ToHaveCountAsync(0);
        await Expect(ring.Ring).ToHaveCountAsync(0);
        await Expect(presenterClock.Left).ToHaveCountAsync(0);
    }

    // Waits until the clock shows less than it did at {shown}, reloads, and reads it again. The page may lose as many
    // seconds as the reload took (rounded up, with one more for the rounding of each reading), and gain none.
    private static async Task AssertReloadKeepsTheClockAsync(IPage page, Func<Task<int>> read, int shown)
    {
        var before = await Eventually.ReadAsync(read, left => left <= shown - 3);
        before.ShouldBeLessThanOrEqualTo(shown - 3);
        var took = Stopwatch.StartNew();

        await page.ReloadAsync();

        var after = await read();
        after.ShouldBeLessThanOrEqualTo(before, "the clock went back up after a reload");
        after.ShouldBeGreaterThanOrEqualTo(before - (int)Math.Ceiling(took.Elapsed.TotalSeconds) - 2, "the clock lost time in a reload");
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

    // The phone's open-text card (OPEN_RESPONSE_TEST_IDS in src/openResponses/testIds.ts).
    private sealed class AnswerCard(IPage page)
    {
        private ILocator Root => page.GetByTestId("open-response-answer-card");

        public ILocator Box => Root.GetByTestId("open-response-input");

        public ILocator Submit => Root.GetByTestId("open-response-submit");

        public ILocator Mine => Root.GetByTestId("open-response-mine");

        public ILocator Error => Root.GetByTestId("open-response-error");
    }
}
