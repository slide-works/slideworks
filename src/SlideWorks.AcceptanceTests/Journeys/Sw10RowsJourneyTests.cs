using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-10's three row questions on the real app, each from an agent's add_slide to the big screen: scales, a ranking that
// finds one winner and 100 points. Sam's deck goes in over MCP (a join slide, the question with its default settings, so
// results are live and it opens on arrival, and a quote). Sam presents from the presenter window (the test's Page) with
// the audience window, the big screen, as a second tab; the two guests are their own browser contexts at phone size.
// Every step waits on what the screens show, never on a delay. Sw10RoundsJourneyTests uses the same talk.
public class Sw10RowsJourneyTests : AcceptanceTest
{
    public const int SLIDES = 3;
    public const int QUESTION = 2;

    // The first assertion after a hub push, as in the poll's journeys.
    public const float PUSH_TIMEOUT = 15_000;

    private static readonly string[] STATEMENTS =
    [
        "We know our goal", "We can say no", "Reviews are quick", "Builds are quick",
        "We help each other", "Tickets are clear", "We finish what we start", "We release often",
    ];

    // Criteria: an agent adds a Scales slide with eight statements; it opens when the presenter arrives; a phone sends only
    // once all eight are rated; the big screen shows each statement's average of the two guests, the panel names the
    // lowest one, and each phone shows the room's average beside each statement.
    [Test]
    public async Task TeamStageCheck_WhenTwoGuestsRate_ShouldShowTheAverages()
    {
        var talk = await PresentAsync(Page, Context, "Team stage check", "scales", new
        {
            question = "Where is the team today?",
            statements = STATEMENTS,
            minLabel = "Not at all",
            maxLabel = "Completely",
        });
        await using var firstContext = await OpenPhoneContextAsync(Browser);
        var first = await JoinAsync(firstContext, talk);
        await using var secondContext = await OpenPhoneContextAsync(Browser);
        var second = await JoinAsync(secondContext, talk);
        var scales = new ScalesSlideBody(talk.Audience.Slide(QUESTION));

        await ArriveAsync(talk);

        await Expect(talk.Screen.Kicker).ToHaveTextAsync("Scales · 1 to 5");
        await Expect(talk.Screen.Items).ToHaveCountAsync(STATEMENTS.Length);
        await Expect(scales.Drawing(0)).ToHaveCountAsync(0);

        await RateAsync(first, [5, 4, 3, 2, 5, 4, 3, 1]);
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await RateAsync(second, [4, 4, 2, 2, 4, 3, 3, 2]);

        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("2 answers", new() { Timeout = PUSH_TIMEOUT });
        string[] averages = ["4.5", "4.0", "2.5", "2.0", "4.5", "3.5", "3.0", "1.5"];
        for (var statement = 0; statement < STATEMENTS.Length; statement++)
        {
            await Expect(talk.Screen.Slide.Value(statement)).ToHaveTextAsync(averages[statement]);
            await Expect(scales.Average(statement)).ToHaveCountAsync(1);
            await Expect(scales.Curve(statement)).ToHaveCountAsync(1);
        }
        await Expect(scales.Ends).ToContainTextAsync("1 · Not at all");
        await Expect(scales.Ends).ToContainTextAsync("Completely · 5");
        await Expect(talk.Panel.Answered).ToHaveTextAsync("2 answers");
        await Expect(talk.Panel.Summary).ToHaveTextAsync("Lowest: We release often, 1.5");
        var input = new GuestScalesInput(first.Page);
        await Expect(input.Room(0)).ToHaveTextAsync("Room 4.5", new() { Timeout = PUSH_TIMEOUT });
        await Expect(input.Room(7)).ToHaveTextAsync("Room 1.5");
        await Expect(first.Card.Answered).ToHaveTextAsync("2 answers so far");
        await Expect(new GuestScalesInput(second.Page).Room(7)).ToHaveTextAsync("Room 1.5", new() { Timeout = PUSH_TIMEOUT });
    }

    // Criteria: a ranking set to find one winner shows the run-off. Two guests with different first choices tie on the
    // second count, so the one with the better average place leads while the question is open and wins once it is closed,
    // and the slide says a tie was settled.
    [Test]
    public async Task Ranking_WhenSetToFindOneWinner_ShouldShowWhoWins()
    {
        string[] items = ["Flaky tests", "Slow reviews", "Long builds", "Unclear tickets"];
        var talk = await PresentAsync(Page, Context, "Ranking", "ranking", new { question = "What should we fix first?", items, find = "winner" });
        await using var firstContext = await OpenPhoneContextAsync(Browser);
        var first = await JoinAsync(firstContext, talk);
        await using var secondContext = await OpenPhoneContextAsync(Browser);
        var second = await JoinAsync(secondContext, talk);
        var runoff = new RunoffSlideBody(talk.Audience.Slide(QUESTION));

        await ArriveAsync(talk);

        await Expect(talk.Screen.Kicker).ToHaveTextAsync("Ranking · Find one winner");
        await Expect(talk.Screen.Items).ToHaveCountAsync(items.Length);
        await Expect(runoff.Columns).ToHaveCountAsync(0);

        // The last item fills itself in: Unclear tickets on the first phone, Flaky tests on the second.
        await RankAsync(first, [0, 1, 2]);
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await RankAsync(second, [2, 1, 3]);

        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("2 answers", new() { Timeout = PUSH_TIMEOUT });
        // Three counts: the two items nobody put first go out together. The two left have a vote each, so the worse
        // average place puts Flaky tests out, and Long builds then has both answers. By average place alone Slow reviews,
        // level with Long builds and written first, would lead; a tie settled by written order would leave Flaky tests.
        await Expect(runoff.Heading(1)).ToHaveTextAsync("First choices");
        await Expect(runoff.Heading(2)).ToHaveTextAsync("Count 2");
        await Expect(runoff.Heading(3)).ToHaveTextAsync("Last count");
        await Expect(runoff.Votes(1, 0)).ToHaveTextAsync("1");
        await Expect(runoff.Votes(1, 2)).ToHaveTextAsync("1");
        await Expect(runoff.Mark(1, 1)).ToHaveTextAsync("· out");
        await Expect(runoff.Mark(1, 3)).ToHaveTextAsync("· out");
        await Expect(runoff.Mark(2, 0)).ToHaveTextAsync("· out");
        await Expect(runoff.Name(3, 2)).ToHaveTextAsync("Long builds");
        await Expect(runoff.Votes(3, 2)).ToHaveTextAsync("2");
        await Expect(runoff.Mark(3, 2)).ToHaveTextAsync("· leads");
        await Expect(talk.Screen.Slide.Note).ToHaveTextAsync("A tie was settled.");
        await Expect(talk.Panel.Summary).ToHaveTextAsync("Winner so far: Long builds");
        await Expect(new GuestRankingInput(first.Page).Rooms)
            .ToHaveTextAsync(["Room: 2", "Room: 3", "Room: 1", "Room: 4"], new() { Timeout = PUSH_TIMEOUT });

        await talk.Panel.Close.ClickAsync();

        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Closed", new() { Timeout = PUSH_TIMEOUT });
        await Expect(runoff.Mark(3, 2)).ToHaveTextAsync("· wins");
        await Expect(talk.Panel.Summary).ToHaveTextAsync("Winner: Long builds");
        await Expect(first.Card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(second.Card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
    }

    // Criteria: a phone sends only once all 100 points are used; the big screen lists the options by the room's average,
    // most first, and each phone shows the room's average beside each option.
    [Test]
    public async Task Points_WhenAllAreUsed_ShouldShowTheRoomsAverage()
    {
        string[] options = ["Tests", "Docs", "Tooling", "Hiring"];
        var talk = await PresentAsync(Page, Context, "Points", "points", new { question = "Where should the time go?", options });
        await using var firstContext = await OpenPhoneContextAsync(Browser);
        var first = await JoinAsync(firstContext, talk);
        await using var secondContext = await OpenPhoneContextAsync(Browser);
        var second = await JoinAsync(secondContext, talk);

        await ArriveAsync(talk);

        await Expect(talk.Screen.Kicker).ToHaveTextAsync("100 points");
        await Expect(talk.Screen.Items).ToContainTextAsync(options);

        await GiveAsync(first, [50, 30, 20, 0]);
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await GiveAsync(second, [20, 60, 0, 20]);

        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("2 answers", new() { Timeout = PUSH_TIMEOUT });
        // Most first; the two level options keep their written order.
        await Expect(talk.Screen.Items).ToContainTextAsync(["Docs", "Tests", "Tooling", "Hiring"]);
        string[] averages = ["35", "45", "10", "10"];
        for (var option = 0; option < options.Length; option++)
        {
            await Expect(talk.Screen.Slide.Value(option)).ToHaveTextAsync(averages[option]);
        }
        await Expect(talk.Screen.Slide.Bar(1)).ToHaveCountAsync(1);
        await Expect(talk.Screen.Slide.Note).ToHaveTextAsync("Average points per person");
        await Expect(talk.Panel.Summary).ToHaveTextAsync("Most points: Docs, 45");
        await Expect(new GuestPointsInput(first.Page).Rooms)
            .ToHaveTextAsync(["Room 35", "Room 45", "Room 10", "Room 10"], new() { Timeout = PUSH_TIMEOUT });
        await Expect(new GuestPointsInput(second.Page).Rooms)
            .ToHaveTextAsync(["Room 35", "Room 45", "Room 10", "Room 10"], new() { Timeout = PUSH_TIMEOUT });
    }

    // A score for every statement, then Send, which works only once the last one is rated.
    private async Task RateAsync(Phone phone, int[] scores)
    {
        var input = new GuestScalesInput(phone.Page);
        await Expect(input.Score(0, scores[0])).ToBeEnabledAsync(new() { Timeout = PUSH_TIMEOUT });
        for (var statement = 0; statement < scores.Length; statement++)
        {
            await Expect(phone.Card.Send).ToBeDisabledAsync();
            await input.Score(statement, scores[statement]).ClickAsync();
            await Expect(input.Score(statement, scores[statement])).ToBeCheckedAsync();
        }
        await SendAsync(phone);
    }

    // Taps the items in the order given; with one item left, it takes the last place by itself.
    private async Task RankAsync(Phone phone, int[] taps)
    {
        var input = new GuestRankingInput(phone.Page);
        await Expect(input.Items.Nth(taps[0])).ToBeEnabledAsync(new() { Timeout = PUSH_TIMEOUT });
        for (var place = 0; place < taps.Length; place++)
        {
            await Expect(phone.Card.Send).ToBeDisabledAsync();
            await input.Items.Nth(taps[place]).ClickAsync();
            await Expect(input.Places.Nth(taps[place])).ToHaveTextAsync($"{place + 1}");
        }
        var left = Enumerable.Range(0, taps.Length + 1).Except(taps).Single();
        await Expect(input.Places.Nth(left)).ToHaveTextAsync($"{taps.Length + 1}");
        await SendAsync(phone);
    }

    // Gives each option its points, five a tap. Send stays off until the hundredth point is used.
    private async Task GiveAsync(Phone phone, int[] points)
    {
        var input = new GuestPointsInput(phone.Page);
        await Expect(input.More.Nth(0)).ToBeEnabledAsync(new() { Timeout = PUSH_TIMEOUT });
        var left = 100;
        for (var option = 0; option < points.Length; option++)
        {
            for (var given = 0; given < points[option]; given += 5)
            {
                await Expect(phone.Card.Send).ToBeDisabledAsync();
                await input.More.Nth(option).ClickAsync();
                left -= 5;
                await Expect(input.Left).ToHaveTextAsync($"{left} points left");
            }
            await Expect(input.Values.Nth(option)).ToHaveTextAsync($"{points[option]}");
        }
        await Expect(phone.Card.Progress).ToHaveTextAsync("All 100 used");
        await SendAsync(phone);
    }

    private async Task SendAsync(Phone phone)
    {
        await Expect(phone.Card.Send).ToBeEnabledAsync();
        await phone.Card.Send.ClickAsync();
        await Expect(phone.Card.Sent).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
    }

    // Moves to the question, which opens by itself, and waits until the panel and the big screen both say so.
    private async Task ArriveAsync(Talk talk)
    {
        await MoveToAsync(talk, "ArrowRight", QUESTION);
        await Expect(talk.Panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("0 answers");
    }

    public static Task MoveToAsync(Talk talk, string key, int to)
        => Talks.MoveToAsync(talk.Presenter, talk.Audience, SLIDES, key, to, PUSH_TIMEOUT);

    // The agent builds the deck; Sam opens the presenter window, goes live and opens the audience window beside it. The
    // presenter is on slide 1 when this returns.
    public static async Task<Talk> PresentAsync(IPage page, IBrowserContext context, string title, string layout, object slots)
    {
        string deckId;
        await using (var agent = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
            deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = "join", ["slots"] = new { } });
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = layout, ["slots"] = slots });
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = "quote", ["slots"] = new { quote = "Start small.", attribution = "Sam Rivera" } });
        }

        var presenter = await PollJourney.OpenPresenterAsync(page, deckId);
        await Assertions.Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Assertions.Expect(presenter.Count).ToHaveTextAsync($"1 / {SLIDES}");
        await presenter.Live.GoLive.ClickAsync();
        await Assertions.Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinUrlRead = await PollJourney.ReadAsync(page, $"/api/decks/{deckId}/live", "joinUrl");
        joinUrlRead.Status.ShouldBe(200, joinUrlRead.Body);

        var audienceTab = await context.NewPageAsync();
        var audience = await Talks.OpenAudienceAsync(page, audienceTab, presenter, deckId);
        await page.BringToFrontAsync();
        var slide = audience.Slide(QUESTION);
        var screen = new Screen(new QuestionSlide(slide), new RankingSlideBody(slide).Items);
        return new Talk(deckId, presenter, audience, new PollPanel(page), screen, joinUrlRead.Value.ShouldNotBeNull());
    }

    public static Task<IBrowserContext> OpenPhoneContextAsync(IBrowser browser) => browser.NewContextAsync(new BrowserNewContextOptions
    {
        ViewportSize = new ViewportSize { Width = 360, Height = 740 },
    });

    // A guest scans the code: the phone follows the presenter's slide, with nothing to answer yet.
    public static async Task<Phone> JoinAsync(IBrowserContext context, Talk talk)
    {
        var page = await context.NewPageAsync();
        var guest = await Talks.FollowAsync(page, talk.JoinUrl);
        await Assertions.Expect(guest.ActivityWaiting).ToBeVisibleAsync();
        return new Phone(page, guest, new GuestQuestionCard(page));
    }

    // The presenter window, the audience window, the panel in the one and the question slide in the other, and the join link.
    public sealed record Talk(string DeckId, PresenterPage Presenter, PlayerPage Audience, PollPanel Panel, Screen Screen, string JoinUrl);

    // The question slide on the big screen, its kicker and its rows in the order drawn.
    public sealed record Screen(QuestionSlide Slide, ILocator Items)
    {
        public ILocator Kicker => Slide.Kicker;
    }

    public sealed record Phone(IPage Page, GuestPage Guest, GuestQuestionCard Card);
}
