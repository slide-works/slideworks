using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// The quiz on the real app, on the real clock. An agent adds it over MCP, Sam presents from the presenter window with the
// audience window beside it (in one journey from the phone remote), and each guest is its own 360 by 740 phone. A step
// waits for a state on a screen, never for a number of seconds, and no round is closed by hand. The deck is a join slide,
// the quiz and a quote. Sw11QuizAfterJourneyTests uses the steps at the end of this class.
public class Sw11QuizJourneyTests : AcceptanceTest
{
    public const int QUIZ = 2;
    public const int AFTER = 3;
    public const int SLIDES = 3;

    public const float PUSH_TIMEOUT = 15_000;

    // Longer than the three seconds of getting ready and any limit here, so only a round that never closes runs into it.
    public const float CLOSE_TIMEOUT = 90_000;

    public const string FIRST_QUESTION = "Who do you page first?";
    public const string SECOND_QUESTION = "A runbook can be out of date.";

    public static readonly LocatorAssertionsToBeVisibleOptions Pushed = new() { Timeout = PUSH_TIMEOUT };
    public static readonly LocatorAssertionsToHaveTextOptions PushedText = new() { Timeout = PUSH_TIMEOUT };
    public static readonly LocatorAssertionsToContainTextOptions PushedPart = new() { Timeout = PUSH_TIMEOUT };
    public static readonly LocatorAssertionsToHaveCountOptions PushedCount = new() { Timeout = PUSH_TIMEOUT };

    // What a phone's clock says once at least four of its ten seconds have gone.
    private static readonly Regex LateInTheRound = new(@"^[1-6]\s+s$");

    [Test]
    public async Task Speed_WhenThreeGuestsPlay_ShouldRevealTheFastest()
    {
        // Twenty seconds, for a new phone to load and three guests to answer in turn.
        var talk = await PresentQuizAsync(Page, Context, "speed", "onArrival", 20);
        await using var noorContext = await OpenPhoneContextAsync(Browser);
        var noor = await JoinAsync(noorContext, talk);
        await using var ployContext = await OpenPhoneContextAsync(Browser);
        var ploy = await JoinAsync(ployContext, talk);
        await using var thirdContext = await OpenPhoneContextAsync(Browser);
        var screen = new QuizSlide(talk.AudiencePage);
        var places = new QuizSlidePlaces(talk.AudiencePage);
        var panel = new QuizPanel(Page);

        // Noor names first, so an order by who came first would put Noor ahead of Ploy.
        await MoveAsync(talk, "ArrowRight", QUIZ);
        await NameAsync(noor, "Noor");
        await NameAsync(ploy, "Ploy");
        await Expect(screen.WallNames).ToHaveCountAsync(2, PushedCount);

        // The clock starts by itself. Each answer is in before the next guest taps.
        await talk.Presenter.PressAsync("ArrowRight");
        await AnswerAsync(ploy, 0);
        await Expect(screen.Tiles).ToHaveCountAsync(3, PushedCount);
        var sent = await noor.Page.RunAndWaitForRequestAsync(
            () => AnswerAsync(noor, 0),
            request => request.Method == "PUT" && request.Url.EndsWith("/poll/answer", StringComparison.Ordinal));

        // A second tap, on another answer, changes nothing.
        await noor.Question.Answer(1).DispatchEventAsync("click");
        await Expect(noor.Question.Answer(0)).ToHaveAttributeAsync("aria-pressed", "true");
        await Expect(noor.Question.Answer(1)).ToHaveAttributeAsync("aria-pressed", "false");
        await AssertTheFirstPickStandsAsync(noor, sent);
        await Expect(panel.Answered).ToHaveTextAsync("2 answers", PushedText);
        await ExpectAnswerHiddenAsync(screen, noor, ploy);

        await ClosedByTheClockAsync(panel.State, noor, ploy);
        await Expect(screen.Status).ToHaveTextAsync("Closed", PushedText);
        await ExpectAnswerHiddenAsync(screen, noor, ploy);
        await noor.Page.ReloadAsync();
        await Expect(noor.Question.Answer(0)).ToHaveAttributeAsync("aria-pressed", "true", new() { Timeout = PUSH_TIMEOUT });

        await PressAsync(panel.Answer, screen.TileCorrect(0));
        await Expect(screen.TileCount(0)).ToContainTextAsync("2");
        await Expect(screen.TileCount(1)).ToContainTextAsync("0");
        await Expect(screen.GotRight).ToBeVisibleAsync();
        await Expect(ploy.Question.Verdict).ToContainTextAsync("You’re 1st of 2.", PushedPart);
        await Expect(noor.Question.Verdict).ToContainTextAsync("You’re 2nd of 2.", PushedPart);
        await Expect(noor.Question.Correct).ToBeVisibleAsync();

        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.BoardNames).ToHaveTextAsync(["Ploy", "Noor"], PushedText);
        await Expect(ploy.Place.Place).ToHaveTextAsync("1st", PushedText);
        await Expect(noor.Place.Place).ToHaveTextAsync("2nd", PushedText);
        await ExpectNoNameOnCardAsync(ploy, "Noor");

        // The third guest arrives as question 2 gets ready, is given a name and answers last.
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(screen.Question).ToHaveTextAsync(SECOND_QUESTION, PushedText);
        var third = await JoinAsync(thirdContext, talk, waiting: false);
        await Expect(third.Name.NoticeName).ToBeVisibleAsync(Pushed);
        var thirdName = await third.Name.NoticeName.InnerTextAsync();
        thirdName.ShouldNotBeNullOrWhiteSpace();
        await AnswerAsync(ploy, 0);
        await AnswerAsync(noor, 0);
        await AnswerAsync(third, 0);
        await ExpectAnswerHiddenAsync(screen, ploy, third);

        await ClosedByTheClockAsync(panel.State, noor, ploy, third);
        await PressAsync(panel.Answer, screen.TileCorrect(0));
        await Expect(third.Name.NoticeJoined).ToContainTextAsync("You joined during question 2", PushedPart);
        await Expect(third.Question.Verdict).ToContainTextAsync("You’re 3rd of 3.", PushedPart);
        await Expect(ploy.Question.Verdict).ToContainTextAsync("You’re 1st of 3.", PushedPart);

        // The winners, one press for each place. Nobody is named before their press.
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.PodiumBlocks).ToHaveCountAsync(3, PushedCount);
        await Expect(ploy.Place.LookUp).ToBeVisibleAsync(Pushed);
        await Expect(ploy.Place.Place).ToHaveCountAsync(0);
        await Expect(places.PodiumNames).ToHaveCountAsync(0);
        await ExpectNoNameOnCardAsync(ploy, "Noor");
        foreach (var name in new[] { "Ploy", "Noor", thirdName })
        {
            await Expect(screen.Root).Not.ToContainTextAsync(name);
        }

        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.PodiumNames).ToHaveTextAsync([thirdName], PushedText);
        await Expect(screen.Root).Not.ToContainTextAsync("Ploy");
        await Expect(screen.Root).Not.ToContainTextAsync("Noor");
        await ExpectNoNameOnCardAsync(ploy, "Noor");
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.PodiumNames).ToHaveTextAsync(["Noor", thirdName], PushedText);
        await Expect(screen.Root).Not.ToContainTextAsync("Ploy");
        await Expect(ploy.Place.Place).ToHaveCountAsync(0);
        await ExpectNoNameOnCardAsync(ploy, "Noor");
        await talk.Presenter.PressAsync("ArrowRight");

        // The blocks stand second, first, third.
        await Expect(places.PodiumNames).ToHaveTextAsync(["Noor", "Ploy", thirdName], PushedText);
        await Expect(screen.Headline).ToHaveTextAsync(new Regex(@"^\W*Ploy\W* wins$"));
        await Expect(ploy.Place.Place).ToHaveTextAsync("1st", PushedText);
        await Expect(ploy.Place.Won).ToBeVisibleAsync();
        await Expect(ploy.Place.Right).ToHaveTextAsync("2 of 2 right");
        await Expect(noor.Place.Place).ToHaveTextAsync("2nd", PushedText);
        await Expect(noor.Place.Won).ToHaveCountAsync(0);
        await Expect(third.Place.Place).ToHaveTextAsync("3rd", PushedText);
        await Expect(third.Place.Right).ToHaveTextAsync("1 of 2 right");
    }

    [Test]
    public async Task Accuracy_WhenPointsAreLevel_ShouldPutTheQuickerFirst()
    {
        var talk = await PresentQuizAsync(Page, Context, "accuracy", "manual");
        await using var remoteContext = await Browser.NewContextAsync(new BrowserNewContextOptions
        {
            BaseURL = AcceptanceApp.BaseUrl,
            ViewportSize = new ViewportSize { Width = 360, Height = 740 },
            IsMobile = true,
            HasTouch = true,
        });
        var remotePage = await remoteContext.NewPageAsync();
        await SignIn.AsAsync(remotePage, TestUser.Sam);
        var remote = new SpeakerPage(remotePage);
        await remote.GotoAsync(talk.DeckId);
        await remote.IsLiveAsync();
        var strip = new QuizStrip(remotePage);
        await using var noorContext = await OpenPhoneContextAsync(Browser);
        var noor = await JoinAsync(noorContext, talk);
        await using var ployContext = await OpenPhoneContextAsync(Browser);
        var ploy = await JoinAsync(ployContext, talk);
        var screen = new QuizSlide(talk.AudiencePage);
        var places = new QuizSlidePlaces(talk.AudiencePage);

        await remote.Next.ClickAsync();
        await Expect(remote.Count).ToHaveTextAsync($"{QUIZ} / {SLIDES}", PushedText);
        await NameAsync(noor, "Noor");
        await NameAsync(ploy, "Ploy");
        await strip.Fold.ClickAsync();
        await Expect(strip.Ready).ToHaveTextAsync("2 ready", PushedText);

        // Question 1: the presenter starts it, and Noor answers well after Ploy.
        await remote.Next.ClickAsync();
        await Expect(strip.State).ToHaveTextAsync("Waiting", PushedText);
        await Expect(ploy.Question.WillStart).ToBeVisibleAsync(Pushed);
        await Expect(screen.Tiles).ToHaveCountAsync(0);
        await Expect(ploy.Question.Answer(0)).ToHaveCountAsync(0);
        await StartAsync(strip);
        await AnswerAsync(ploy, 0);
        await Expect(screen.Tiles).ToHaveCountAsync(3, PushedCount);
        await Expect(noor.Clock.Seconds).ToHaveTextAsync(LateInTheRound, new() { Timeout = CLOSE_TIMEOUT });
        await AnswerAsync(noor, 0);
        await Expect(strip.Answered).ToHaveTextAsync("2 of 2 answered", PushedText);
        await Expect(strip.Correct).ToHaveCountAsync(0);
        await ClosedByTheClockAsync(strip.State, noor, ploy);
        await Expect(strip.Correct).ToHaveCountAsync(0);
        await PressAsync(strip.Answer, strip.Correct);
        await Expect(strip.Correct).ToContainTextAsync("The on-call engineer");
        await Expect(ploy.Question.Verdict).ToContainTextAsync("You’re 1st of 2.", PushedPart);
        await Expect(noor.Question.Verdict).ToContainTextAsync("You’re 2nd of 2.", PushedPart);

        await remote.Next.ClickAsync();
        await Expect(places.BoardNames).ToHaveTextAsync(["Ploy", "Noor"], PushedText);
        await Expect(places.BoardPlaces).ToHaveTextAsync(["1", "2"]);

        // Question 2: Noor is first by a moment, which is far less than Ploy's lead on question 1.
        await remote.Next.ClickAsync();
        await Expect(strip.State).ToHaveTextAsync("Waiting", PushedText);
        await StartAsync(strip);
        await AnswerAsync(noor, 0);
        await AnswerAsync(ploy, 0);
        await ClosedByTheClockAsync(strip.State, noor, ploy);
        await PressAsync(strip.Answer, strip.Correct);
        await Expect(ploy.Question.Verdict).ToContainTextAsync("You’re 1st of 2.", PushedPart);

        await remote.Next.ClickAsync();
        var third = strip.Next.Filter(new() { HasText = "Reveal third place" });
        var second = strip.Next.Filter(new() { HasText = "Reveal second place" });
        var winner = strip.Next.Filter(new() { HasText = "Reveal the winner" });
        await Expect(third).ToBeVisibleAsync(Pushed);
        await Expect(places.PodiumNames).ToHaveCountAsync(0);
        await PressAsync(third, second);
        await PressAsync(second, winner);
        await Expect(places.PodiumNames).ToHaveTextAsync(["Noor"], PushedText);
        await PressAsync(winner, strip.Again);

        await Expect(places.PodiumNames).ToHaveTextAsync(["Noor", "Ploy"], PushedText);
        await Expect(screen.Headline).ToHaveTextAsync(new Regex(@"^\W*Ploy\W* wins$"));
        await Expect(strip.NoThird).ToHaveTextAsync("Only 2 played, so there is no third place.");
        await Expect(ploy.Place.Place).ToHaveTextAsync("1st", PushedText);
        await Expect(noor.Place.Place).ToHaveTextAsync("2nd", PushedText);
        await Expect(ploy.Place.Points).ToHaveTextAsync("of 2 · 2,000 points");
        await Expect(noor.Place.Points).ToHaveTextAsync("of 2 · 2,000 points");
        (await ReadTimeAsync(ploy.Place.Right)).ShouldBeLessThan(await ReadTimeAsync(noor.Place.Right));
    }

    [Test]
    public async Task Presenter_WhenTheyLeaveAndComeBack_ShouldBeOnTheSameStep()
    {
        var talk = await PresentQuizAsync(Page, Context, "speed", "onArrival");
        await using var context = await OpenPhoneContextAsync(Browser);
        var ploy = await JoinAsync(context, talk);
        var screen = new QuizSlide(talk.AudiencePage);
        var places = new QuizSlidePlaces(talk.AudiencePage);
        var panel = new QuizPanel(Page);

        await MoveAsync(talk, "ArrowRight", QUIZ);
        await NameAsync(ploy, "Ploy");
        await talk.Presenter.PressAsync("ArrowRight");
        await AnswerAsync(ploy, 0);
        await ClosedByTheClockAsync(panel.State, ploy);

        // Away from a closed question and back: it is still closed, with its answer, and doesn't run again.
        await JumpAsync(talk, AFTER);
        await Expect(panel.Root).ToHaveCountAsync(0);
        await JumpAsync(talk, QUIZ);
        await ShowAnswerAtOnceAsync(panel, screen);
        await Expect(panel.State).ToHaveTextAsync("Answer shown", PushedText);
        await Expect(panel.Question).ToHaveTextAsync(FIRST_QUESTION);
        await Expect(panel.Answered).ToHaveTextAsync("1 answer");
        await Expect(ploy.Question.Verdict).ToContainTextAsync("You got it.", PushedPart);

        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.BoardNames).ToHaveTextAsync(["Ploy"], PushedText);
        await Expect(ploy.Place.Points).ToBeVisibleAsync(Pushed);
        var points = await ploy.Place.Points.InnerTextAsync();

        // Away from the leaderboard and back, this time by the arrow from the slide before.
        await JumpAsync(talk, 1);
        await MoveAsync(talk, "ArrowRight", QUIZ);
        await Expect(panel.State).ToHaveTextAsync("Leaderboard", PushedText);
        await Expect(places.BoardNames).ToHaveTextAsync(["Ploy"], PushedText);
        await Expect(ploy.Place.Points).ToHaveTextAsync(points, PushedText);

        // Leaving an open question closes it, and the answer in it counts.
        await talk.Presenter.PressAsync("ArrowRight");
        await AnswerAsync(ploy, 0);
        await JumpAsync(talk, AFTER);
        await Expect(ploy.Card.Root).ToHaveCountAsync(0, PushedCount);
        await MoveAsync(talk, "ArrowLeft", QUIZ);
        // Sooner than the ten seconds would have closed it.
        await Expect(panel.State).ToHaveTextAsync("Closed", new() { Timeout = 5_000 });
        await Expect(panel.Question).ToHaveTextAsync(SECOND_QUESTION);
        await Expect(panel.Answered).ToHaveTextAsync("1 answer");
        await Expect(ploy.Question.Closed).ToBeVisibleAsync(Pushed);
        await Expect(ploy.Clock.Root).ToHaveCountAsync(0);
        await ShowAnswerAtOnceAsync(panel, screen);
        await Expect(ploy.Question.Verdict).ToContainTextAsync("You got it.", PushedPart);

        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(panel.Next).ToHaveTextAsync("Reveal third place", PushedText);
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(panel.Next).ToHaveTextAsync("Reveal second place", PushedText);
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(panel.Next).ToHaveTextAsync("Reveal the winner", PushedText);
        await JumpAsync(talk, AFTER);
        await Expect(panel.Root).ToHaveCountAsync(0);
        await JumpAsync(talk, QUIZ);
        await Expect(panel.Next).ToHaveTextAsync("Reveal the winner", PushedText);
        await Expect(places.PodiumBlocks).ToHaveCountAsync(3, PushedCount);
        await Expect(places.PodiumNames).ToHaveCountAsync(0);

        // Two places are still revealed, so one press names the winner, with the points of both questions.
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.PodiumNames).ToHaveTextAsync(["Ploy"], PushedText);
        await Expect(ploy.Place.Right).ToHaveTextAsync("2 of 2 right", PushedText);
        ReadPoints(await ploy.Place.Points.InnerTextAsync()).ShouldBeGreaterThan(ReadPoints(points));
    }

    // Sam's deck over MCP: a join slide, a quiz of two questions with a leaderboard between them and a quote. Then Sam
    // goes live and the audience window opens. The presenter is on slide 1 when this returns.
    public static async Task<Talk> PresentQuizAsync(
        IPage page, IBrowserContext context, string scoring, string opens, int limit = 10)
    {
        var quiz = new Dictionary<string, object?>
        {
            ["layout"] = "quiz",
            ["slots"] = new
            {
                title = "On-call basics: what did you learn?",
                questions = new object[]
                {
                    new { question = FIRST_QUESTION, options = new[] { "The on-call engineer", "Your manager", "The whole team" }, leaderboard = true },
                    new { question = SECOND_QUESTION, kind = "true-false" },
                },
            },
            ["quiz"] = new { scoring, limit, opens, correct = new[] { 1, 1 } },
        };
        Dictionary<string, object?>[] slides =
        [
            new() { ["layout"] = "join", ["slots"] = new { } },
            quiz,
            new() { ["layout"] = "quote", ["slots"] = new { quote = "Start small.", attribution = "Sam Rivera" } },
        ];
        string deckId;
        await using (var agent = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"On-call quiz {Guid.NewGuid():N}" });
            deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
            foreach (var slide in slides)
            {
                await AgentSeed.CallAsync(agent, "add_slide", new(slide) { ["deck"] = deckId });
            }
        }

        var presenter = await PollJourney.OpenPresenterAsync(page, deckId);
        await Assertions.Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Assertions.Expect(presenter.Count).ToHaveTextAsync($"1 / {SLIDES}");
        await presenter.Live.GoLive.ClickAsync();
        await Assertions.Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinRead = await PollJourney.ReadAsync(page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);

        var audienceTab = await context.NewPageAsync();
        var audience = await Talks.OpenAudienceAsync(page, audienceTab, presenter, deckId);
        await page.BringToFrontAsync();
        return new Talk(deckId, presenter, audience, audienceTab, joinRead.Value.ShouldNotBeNull());
    }

    public static Task<IBrowserContext> OpenPhoneContextAsync(IBrowser browser) => browser.NewContextAsync(new BrowserNewContextOptions
    {
        ViewportSize = new ViewportSize { Width = 360, Height = 740 },
    });

    // A guest scans the code. Without `waiting`, the quiz is already on screen, so the phone opens on its card.
    public static async Task<Phone> JoinAsync(IBrowserContext context, Talk talk, bool waiting = true)
    {
        var page = await context.NewPageAsync();
        var guest = await Talks.FollowAsync(page, talk.JoinUrl);
        if (waiting)
        {
            await Assertions.Expect(guest.ActivityWaiting).ToBeVisibleAsync();
        }

        return new Phone(
            page,
            new GuestQuizCard(page),
            new GuestQuizName(page),
            new GuestQuizQuestion(page),
            new GuestQuizPlace(page),
            new GuestClock(page));
    }

    public static async Task NameAsync(Phone phone, string name)
    {
        // The box arrives with a suggested name, which would replace what was typed before it came.
        await Assertions.Expect(phone.Name.Box).ToHaveValueAsync(new Regex(@"\S"), new() { Timeout = PUSH_TIMEOUT });
        await phone.Name.Box.FillAsync(name);
        await phone.Name.Play.ClickAsync();
        await Assertions.Expect(phone.Name.Named).ToHaveTextAsync(name, PushedText);
    }

    // Taps an answer as soon as the question is open and waits until the server holds it.
    public static async Task AnswerAsync(Phone phone, int position)
    {
        await phone.Question.Answer(position).ClickAsync(new() { Timeout = PUSH_TIMEOUT });
        await Assertions.Expect(phone.Question.Sent).ToBeVisibleAsync(Pushed);
    }

    // The round runs out by itself and every clock goes.
    public static async Task ClosedByTheClockAsync(ILocator state, params Phone[] phones)
    {
        await Assertions.Expect(state).ToHaveTextAsync("Closed", new() { Timeout = CLOSE_TIMEOUT });
        foreach (var phone in phones)
        {
            await Assertions.Expect(phone.Question.Closed).ToBeVisibleAsync(Pushed);
            await Assertions.Expect(phone.Clock.Root).ToHaveCountAsync(0);
        }
    }

    // One press. While the quiz's buttons take none they say so (aria-disabled), and the click waits for that to go.
    public static async Task PressAsync(ILocator button, ILocator done)
    {
        await button.ClickAsync(new() { Timeout = PUSH_TIMEOUT });
        await Assertions.Expect(done).ToBeVisibleAsync(Pushed);
    }

    // Start the question. The three seconds of getting ready may pass unseen, so it waits only for Waiting to end.
    private static async Task StartAsync(QuizStrip strip)
    {
        await strip.Start.ClickAsync(new() { Timeout = PUSH_TIMEOUT });
        await Assertions.Expect(strip.State).Not.ToHaveTextAsync("Waiting", new() { Timeout = PUSH_TIMEOUT });
    }

    // Show the answer, with the right tile up within eight seconds of asking. A closed question that ran again on coming
    // back would offer no such button until its ten seconds were up.
    private static async Task ShowAnswerAtOnceAsync(QuizPanel panel, QuizSlide screen)
    {
        const float SOON = 8_000;
        var asked = Stopwatch.StartNew();
        await panel.Answer.ClickAsync(new() { Timeout = SOON });
        await Assertions.Expect(screen.TileCorrect(0))
            .ToBeVisibleAsync(new() { Timeout = Math.Max(1, SOON - (float)asked.Elapsed.TotalMilliseconds) });
    }

    // Sends the phone's own answer again with another pick, as a second tab would. The first one is what comes back.
    private static async Task AssertTheFirstPickStandsAsync(Phone phone, IRequest sent)
    {
        var first = JsonDocument.Parse(sent.PostData.ShouldNotBeNull()).RootElement;
        var round = first.GetProperty("round").GetString();
        var pick = first.GetProperty("picks")[0].GetInt32();
        var again = await phone.Page.APIRequest.PutAsync(sent.Url, new APIRequestContextOptions
        {
            DataObject = new { round, picks = new[] { pick + 1 }, revision = 0 },
            Headers = new Dictionary<string, string> { ["Origin"] = new Uri(sent.Url).GetLeftPart(UriPartial.Authority) },
        });
        var body = await again.TextAsync();
        again.Status.ShouldBe(200, body);
        var picks = JsonDocument.Parse(body).RootElement.GetProperty("picks").EnumerateArray().Select(pick => pick.GetInt32()).ToList();
        picks.ShouldBe([pick], body);
    }

    private static async Task ExpectNoNameOnCardAsync(Phone phone, string name)
    {
        await Assertions.Expect(phone.Card.Root).ToBeVisibleAsync(Pushed);
        await Assertions.Expect(phone.Card.Root).Not.ToContainTextAsync(name);
    }

    // A key to another slide: the presenter and audience windows both show it when this returns.
    public static Task MoveAsync(Talk talk, string key, int to) =>
        Talks.MoveToAsync(talk.Presenter, talk.Audience, SLIDES, key, to, PUSH_TIMEOUT);

    private static async Task JumpAsync(Talk talk, int to)
    {
        await talk.Presenter.JumpToAsync(to);
        await Assertions.Expect(talk.Presenter.Count).ToHaveTextAsync($"{to} / {SLIDES}", PushedText);
        await Assertions.Expect(talk.Audience.Layer(to)).ToHaveAttributeAsync("data-active", "true", new() { Timeout = PUSH_TIMEOUT });
    }

    private static async Task ExpectAnswerHiddenAsync(QuizSlide screen, params Phone[] phones)
    {
        await Assertions.Expect(screen.TileCorrect(0)).ToHaveCountAsync(0);
        await Assertions.Expect(screen.TileCount(0)).ToHaveCountAsync(0);
        await Assertions.Expect(screen.GotRight).ToHaveCountAsync(0);
        foreach (var phone in phones)
        {
            await Assertions.Expect(phone.Question.Correct).ToHaveCountAsync(0);
            await Assertions.Expect(phone.Question.Verdict).ToHaveCountAsync(0);
        }
    }

    // The seconds in "2 of 2 right in 7.4 s".
    private static async Task<double> ReadTimeAsync(ILocator right)
    {
        await Assertions.Expect(right).ToHaveTextAsync(new Regex(@"^2 of 2 right in [\d.]+ s$"), PushedText);
        return double.Parse(Regex.Match(await right.InnerTextAsync(), @"in ([\d.]+) s").Groups[1].Value, CultureInfo.InvariantCulture);
    }

    // The points in "of 2 · 1,234 points".
    private static int ReadPoints(string line) =>
        int.Parse(Regex.Match(line, @"· ([\d,]+) point").Groups[1].Value, NumberStyles.AllowThousands, CultureInfo.InvariantCulture);

    public sealed record Talk(string DeckId, PresenterPage Presenter, PlayerPage Audience, IPage AudiencePage, string JoinUrl);

    public sealed record Phone(
        IPage Page,
        GuestQuizCard Card,
        GuestQuizName Name,
        GuestQuizQuestion Question,
        GuestQuizPlace Place,
        GuestClock Clock);
}
