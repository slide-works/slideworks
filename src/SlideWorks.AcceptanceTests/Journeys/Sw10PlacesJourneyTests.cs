using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using ModelContextProtocol.Client;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;
using static SlideWorks.AcceptanceTests.Journeys.Sw10RowsJourneyTests;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-10's three place questions on the real app, each from an agent's add_slide to the big screen: a 2x2 grid, guess the
// number and a pin on a picture. The talk is Sw10RowsJourneyTests' (a join slide, the question, a quote), with each
// question's default settings, so results wait for the close. The phones are 360 by 740 with touch.
public class Sw10PlacesJourneyTests : AcceptanceTest
{
    private static readonly string[] IDEAS = ["Faster test runs", "Dark mode"];

    // In the HTML the app is served as, so a page's own document was among what it heard.
    private const string APP_ROOT = "<div id=\"root\">";

    // Criteria: two guests place two ideas by touch; the big screen keeps them to itself until the question closes, then
    // shows each idea at the average of its two places, the one placed high near the top and the one placed low near the
    // bottom.
    [Test]
    public async Task Grid_WhenTwoGuestsPlaceIdeas_ShouldShowThemAfterClose()
    {
        var talk = await PresentPlacesAsync("2x2 grid", "grid", (_, _) => Task.FromResult(GridSlots()));
        await using var firstContext = await OpenTouchContextAsync();
        var first = await JoinAsync(firstContext, talk);
        await using var secondContext = await OpenTouchContextAsync();
        var second = await JoinAsync(secondContext, talk);
        var grid = new GridSlideBody(talk.Audience.Slide(QUESTION));

        await ArriveAsync(talk);

        await Expect(talk.Screen.Kicker).ToHaveTextAsync("2×2 grid");
        await Expect(grid.Plot).ToHaveCountAsync(1);
        // Shares of the pad from the left and from the top.
        await PlaceAsync(first, [(0.75, 0.15), (0.25, 0.85)]);
        await PlaceAsync(second, [(0.65, 0.25), (0.35, 0.75)]);
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("2 answers", new() { Timeout = PUSH_TIMEOUT });
        await Expect(grid.Disc(0)).ToHaveCountAsync(0);
        await Expect(grid.Disc(1)).ToHaveCountAsync(0);

        await talk.Panel.Close.ClickAsync();

        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Closed", new() { Timeout = PUSH_TIMEOUT });
        await Expect(grid.Disc(0)).ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
        await Expect(grid.Disc(1)).ToHaveCountAsync(1);
        // The averages are 0.7 and 0.3 across, 0.8 and 0.2 up. The axes end a little inside the frame, so a disc stands
        // within a few hundredths of its share.
        var high = await ShareOfAsync(grid.Disc(0), grid.Plot);
        var low = await ShareOfAsync(grid.Disc(1), grid.Plot);
        high.Across.ShouldBe(0.7, 0.04);
        high.Down.ShouldBe(0.23, 0.05);
        low.Across.ShouldBe(0.3, 0.04);
        low.Down.ShouldBe(0.77, 0.05);
        await Expect(first.Card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(second.Card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
    }

    // Criteria: a guest places both ideas and sends with the keyboard alone, reaching every control with Tab; the big
    // screen then shows each idea where the keys put it.
    [Test]
    public async Task Grid_WhenOnlyTheKeyboardIsUsed_ShouldSend()
    {
        var talk = await PresentPlacesAsync("Keyboard grid", "grid", (_, _) => Task.FromResult(GridSlots()));
        await using var context = await OpenTouchContextAsync();
        var phone = await JoinAsync(context, talk);
        var input = new GuestGridInput(phone.Page);
        var pad = new PlacePad(phone.Page);
        var grid = new GridSlideBody(talk.Audience.Slide(QUESTION));
        await ArriveAsync(talk);
        await Expect(pad.Surface).ToHaveAttributeAsync("aria-disabled", "false", new() { Timeout = PUSH_TIMEOUT });
        await Expect(phone.Card.Send).ToBeDisabledAsync();

        // The first key puts a new idea in the middle; End and Home then take it to an end.
        await TabToAsync(phone.Page, pad.Across);
        await phone.Page.Keyboard.PressAsync("ArrowRight");
        await phone.Page.Keyboard.PressAsync("End");
        await TabToAsync(phone.Page, pad.Up);
        await phone.Page.Keyboard.PressAsync("End");
        await Expect(input.Marks).ToHaveCountAsync(1);
        await TabToAsync(phone.Page, input.Next, back: true);
        await phone.Page.Keyboard.PressAsync("Enter");
        await Expect(input.Idea).ToHaveTextAsync(IDEAS[1]);
        await TabToAsync(phone.Page, pad.Across);
        await phone.Page.Keyboard.PressAsync("ArrowLeft");
        await phone.Page.Keyboard.PressAsync("Home");
        await TabToAsync(phone.Page, pad.Up);
        await phone.Page.Keyboard.PressAsync("Home");
        await Expect(input.Marks).ToHaveCountAsync(2);
        await TabToAsync(phone.Page, phone.Card.Send);
        await phone.Page.Keyboard.PressAsync("Enter");

        await Expect(phone.Card.Sent).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(input.Yours).ToBeVisibleAsync();
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await talk.Panel.Close.ClickAsync();
        await Expect(grid.Disc(0)).ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
        await Expect(grid.Disc(1)).ToHaveCountAsync(1);
        var topRight = await ShareOfAsync(grid.Disc(0), grid.Plot);
        var bottomLeft = await ShareOfAsync(grid.Disc(1), grid.Plot);
        topRight.Across.ShouldBeGreaterThan(0.9);
        topRight.Down.ShouldBeLessThan(0.15);
        bottomLeft.Across.ShouldBeLessThan(0.1);
        bottomLeft.Down.ShouldBeGreaterThan(0.85);
    }

    // Criteria: no guest or big screen learns the real number before the presenter shows it; then each phone says how far
    // off its guess was and how it stands; a new number is hidden again until it is shown.
    [Test]
    public async Task Guess_WhenTheAnswerIsShown_ShouldTellEachGuestHowClose()
    {
        // Numbers that can't turn up by chance in an id, a date or a size.
        const int ANSWER = 739_184_263;
        const int CHANGED = 286_417_539;
        // The big screen, then the two phones, each watched from before it loads anything.
        var screenHeard = new Heard();
        IPage? bigScreen = null;
        var talk = await PresentPlacesAsync(
            "Guess", "guess", (_, _) => Task.FromResult<object>(new { question = "How many requests a day?", lowest = 0, highest = 1_000_000_000 }),
            poll: new { answer = ANSWER }, watch: tab =>
            {
                bigScreen = tab;
                screenHeard.Watch(tab);
            });
        await using var firstContext = await OpenTouchContextAsync();
        var firstHeard = new Heard();
        var first = await JoinWatchedAsync(firstContext, talk, firstHeard);
        await using var secondContext = await OpenTouchContextAsync();
        var secondHeard = new Heard();
        var second = await JoinWatchedAsync(secondContext, talk, secondHeard);
        var body = new GuessSlideBody(talk.Audience.Slide(QUESTION));
        var firstInput = new GuestGuessInput(first.Page);
        var secondInput = new GuestGuessInput(second.Page);

        await ArriveAsync(talk);

        await Expect(talk.Screen.Kicker).ToHaveTextAsync("Guess the number");
        await GuessAsync(first, 739_184_000);
        await GuessAsync(second, 100);
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("2 answers", new() { Timeout = PUSH_TIMEOUT });
        await talk.Panel.Close.ClickAsync();
        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Closed", new() { Timeout = PUSH_TIMEOUT });
        // Closed and not shown: the room sees the spread, and the phones that it closed.
        await Expect(body.Middle).ToHaveTextAsync("Middle guess: 369,592,050", new() { Timeout = PUSH_TIMEOUT });
        await Expect(first.Card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(second.Card.Closed).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        // A card says closed from the hub's message, and the phone reads its view after that: wait for what it reads.
        await firstHeard.ClosedViewAsync();
        await secondHeard.ClosedViewAsync();
        await Expect(body.Real).ToHaveCountAsync(0);
        await Expect(body.Line).ToHaveCountAsync(0);
        await Expect(firstInput.Answer).ToHaveCountAsync(0);
        await Expect(secondInput.Answer).ToHaveCountAsync(0);

        // Everything a guest was sent and shows, the page itself included. A phone gets its own guess back from its send,
        // so what was heard holds it: the search looks at the guest's routes and at the hub.
        foreach (var (phone, heard, sent) in new[] { (first, firstHeard, "739184000"), (second, secondHeard, "100") })
        {
            (await heard.DocumentsAsync()).ShouldContain(text => text.Contains(APP_ROOT));
            var all = await heard.AllAsync();
            all.ShouldContain(text => text.Contains("\"type\":\"guess\""));
            all.ShouldContain(text => text.Contains($"\"values\":[{sent}]"));
            heard.Frames.ShouldContain(text => text.Contains("\"type\":\"guess\""));
            all.ShouldNotContain(text => Holds(text, ANSWER));
            Holds(await phone.Page.ContentAsync(), ANSWER).ShouldBeFalse();
        }
        // The big screen is one of the presenter's windows, so the presenter's view it reads carries the number among the
        // settings, as it carries a poll's correct option (C6). Nothing else it is sent holds it, and it draws none of it.
        (await screenHeard.DocumentsAsync()).ShouldContain(text => text.Contains(APP_ROOT));
        var onScreen = await screenHeard.AllAsync();
        onScreen.ShouldContain(text => text.Contains("\"middle\":369592050"));
        screenHeard.Frames.ShouldContain(text => text.Contains("pollControl"));
        onScreen.Select(WithoutTheSettingsAnswer).ShouldNotContain(text => Holds(text, ANSWER));
        Holds(await bigScreen!.ContentAsync(), ANSWER).ShouldBeFalse();

        await talk.Panel.ShowAnswer.ClickAsync();

        await Expect(body.Real).ToContainTextAsync("739,184,263", new() { Timeout = PUSH_TIMEOUT });
        await Expect(body.Line).ToHaveCountAsync(1);
        await Expect(firstInput.Answer).ToHaveTextAsync("739,184,263", new() { Timeout = PUSH_TIMEOUT });
        await Expect(secondInput.Answer).ToHaveTextAsync("739,184,263", new() { Timeout = PUSH_TIMEOUT });
        // The standing comes with a second read, after a wait of up to three seconds.
        await Expect(firstInput.Said).ToHaveTextAsync(
            "You said 739,184,000, which is 263 away. The one other answer was further off.", new() { Timeout = PUSH_TIMEOUT });
        await Expect(secondInput.Said).ToHaveTextAsync(
            "You said 100, which is 739,184,163 away. The one other answer wasn’t further off.", new() { Timeout = PUSH_TIMEOUT });
        // The same watch catches the number once it is shown, on the API and on the hub, so its silence before meant
        // something.
        foreach (var heard in new[] { firstHeard, secondHeard })
        {
            (await heard.ResponsesAsync()).ShouldContain(text => Holds(text, ANSWER));
            heard.Frames.ShouldContain(text => Holds(text, ANSWER));
        }

        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        await AgentSeed.CallAsync(agent, "update_poll", new() { ["deck"] = talk.DeckId, ["slide"] = QUESTION, ["answer"] = CHANGED });

        await Expect(body.Real).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(body.Line).ToHaveCountAsync(0);
        await Expect(body.Middle).ToHaveCountAsync(1);
        foreach (var (phone, input, heard) in new[] { (first, firstInput, firstHeard), (second, secondInput, secondHeard) })
        {
            await Expect(input.Answer).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
            await Expect(input.Said).ToHaveCountAsync(0);
            await Expect(input.Field).ToHaveCountAsync(1);
            (await heard.AllAsync()).ShouldNotContain(text => Holds(text, CHANGED));
            Holds(await phone.Page.ContentAsync(), CHANGED).ShouldBeFalse();
        }
        (await screenHeard.AllAsync()).Select(WithoutTheSettingsAnswer).ShouldNotContain(text => Holds(text, CHANGED));
        Holds(await bigScreen.ContentAsync(), CHANGED).ShouldBeFalse();
        // The two phones have read nothing over HTTP since the number changed. A guest who joins now does.
        await using var thirdContext = await OpenTouchContextAsync();
        var thirdHeard = new Heard();
        thirdHeard.Watch(thirdContext);
        var third = await thirdContext.NewPageAsync();
        await Talks.FollowAsync(third, talk.JoinUrl);
        await thirdHeard.ClosedViewAsync();
        (await thirdHeard.DocumentsAsync()).ShouldContain(text => text.Contains(APP_ROOT));
        (await thirdHeard.AllAsync()).ShouldNotContain(text => Holds(text, CHANGED));
        Holds(await third.ContentAsync(), CHANGED).ShouldBeFalse();

        await talk.Panel.ShowAnswer.ClickAsync();

        await Expect(body.Real).ToContainTextAsync("286,417,539", new() { Timeout = PUSH_TIMEOUT });
        await Expect(body.Line).ToHaveCountAsync(1);
        await Expect(firstInput.Answer).ToHaveTextAsync("286,417,539", new() { Timeout = PUSH_TIMEOUT });
        await Expect(secondInput.Answer).ToHaveTextAsync("286,417,539", new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstInput.Said).ToHaveTextAsync(
            "You said 739,184,000, which is 452,766,461 away. The one other answer wasn’t further off.", new() { Timeout = PUSH_TIMEOUT });
        await Expect(secondInput.Said).ToHaveTextAsync(
            "You said 100, which is 286,417,439 away. The one other answer was further off.", new() { Timeout = PUSH_TIMEOUT });
    }

    // Criteria: a pin dropped by touch on a scrolled card lands on the big screen at the place of the picture that was
    // tapped. The picture is taller than it is wide, so a mix-up of the two sides shows.
    [Test]
    public async Task Pin_WhenTheCardIsScrolled_ShouldLandWhereItWasTapped()
    {
        // Both are the middle of one of the 50 cells a pin is grouped in, so a pixel of rounding can't move it a cell on.
        const double ACROSS = 0.71;
        const double DOWN = 0.81;
        const string ALT = "A floor plan";
        var talk = await PresentPlacesAsync("Pin", "pin", async (agent, deck) =>
        {
            var image = await UploadPictureAsync(agent, deck, await DrawPictureAsync(600, 900, ACROSS, DOWN));
            return new { question = "Where does the office need work?", image = new { image, alt = ALT } };
        });
        await using var context = await OpenTouchContextAsync();
        var phone = await JoinAsync(context, talk);
        var input = new GuestPinInput(phone.Page);
        var pad = new PlacePad(phone.Page);
        await ArriveAsync(talk);
        await Expect(pad.Surface).ToHaveAttributeAsync("aria-disabled", "false", new() { Timeout = PUSH_TIMEOUT });

        // A finger swipes the card up, beside the picture, where the pad doesn't keep the swipe to itself.
        var before = await BoxAsync(input.Picture);
        var card = await BoxAsync(phone.Card.Scroll);
        var bottom = Math.Min(card.Y + card.Height, 740);
        await SwipeUpAsync(phone.Page, card.X + 25, bottom - 20, bottom - card.Y - 40);
        // On a phone the page scrolls the card.
        var scrolled = await phone.Page.EvaluateAsync<double>("() => window.scrollY");
        scrolled.ShouldBeGreaterThan(20);
        var picture = await BoxAsync(input.Picture);
        picture.Y.ShouldBeLessThan(before.Y - 20);
        ((double)picture.Width / picture.Height).ShouldBe(600.0 / 900, 0.02);

        // The raw touch, so nothing scrolls the landmark into view first.
        var (x, y) = (picture.X + (ACROSS * picture.Width), picture.Y + (DOWN * picture.Height));
        y.ShouldBeInRange(0d, bottom);
        await phone.Page.Touchscreen.TapAsync((float)x, (float)y);
        await Expect(input.Pin).ToHaveCountAsync(1);
        await phone.Card.Send.TapAsync();
        await Expect(phone.Card.Sent).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        var body = new PinSlideBody(talk.Audience.Slide(QUESTION));
        await Expect(body.Heat).ToHaveCountAsync(0);

        await talk.Panel.Close.ClickAsync();

        await Expect(body.Heat).ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
        var onScreen = await BoxAsync(body.Picture);
        var heat = await BoxAsync(body.Heat);
        // The middle of the hottest pixels of the heat map, as shares of the canvas.
        var spot = await body.Heat.EvaluateAsync<double[]>(
            """
            canvas => {
              const { width, height } = canvas;
              const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
              let most = 0;
              for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]);
              let x = 0, y = 0, n = 0;
              for (let i = 3; i < data.length; i += 4) {
                if (data[i] < most * 0.95) continue;
                x += ((i - 3) / 4) % width + 0.5;
                y += Math.floor((i - 3) / 4 / width) + 0.5;
                n++;
              }
              return [x / n / width, y / n / height];
            }
            """);
        var across = (heat.X + (spot[0] * heat.Width) - onScreen.X) / onScreen.Width;
        var down = (heat.Y + (spot[1] * heat.Height) - onScreen.Y) / onScreen.Height;
        // Within 2 hundredths of each side of the picture. A dot is drawn at the middle of its cell of 2 hundredths, so it
        // may stand 1 off, and a touch and the pad's edge each round by about a pixel of a picture some 150 px wide.
        across.ShouldBe(ACROSS, 0.02);
        down.ShouldBe(DOWN, 0.02);
    }

    private static object GridSlots() => new
    {
        question = "Which ideas are worth doing?",
        items = IDEAS,
        x = new[] { "Easy", "Hard" },
        y = new[] { "Small gain", "Big gain" },
    };

    private Task<IBrowserContext> OpenTouchContextAsync() => Browser.NewContextAsync(new BrowserNewContextOptions
    {
        ViewportSize = new ViewportSize { Width = 360, Height = 740 },
        HasTouch = true,
        IsMobile = true,
    });

    // As Sw10RowsJourneyTests.PresentAsync, for a slide whose slots may need a picture uploaded to the deck first, with the
    // question's poll settings, and with a chance to watch the big screen's tab before it loads.
    private async Task<Talk> PresentPlacesAsync(
        string title, string layout, Func<McpClient, string, Task<object>> slots, object? poll = null, Action<IPage>? watch = null)
    {
        string deckId;
        await using (var agent = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
            deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = "join", ["slots"] = new { } });
            var args = new Dictionary<string, object?> { ["deck"] = deckId, ["layout"] = layout, ["slots"] = await slots(agent, deckId) };
            if (poll is not null)
            {
                args["poll"] = poll;
            }
            await AgentSeed.CallAsync(agent, "add_slide", args);
            await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = "quote", ["slots"] = new { quote = "Start small.", attribution = "Sam Rivera" } });
        }

        var presenter = await PollJourney.OpenPresenterAsync(Page, deckId);
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync($"1 / {SLIDES}");
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinUrl = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinUrl.Status.ShouldBe(200, joinUrl.Body);

        var audienceTab = await Context.NewPageAsync();
        watch?.Invoke(audienceTab);
        var audience = await Talks.OpenAudienceAsync(Page, audienceTab, presenter, deckId);
        await Page.BringToFrontAsync();
        var slide = audience.Slide(QUESTION);
        var screen = new Screen(new QuestionSlide(slide), new RankingSlideBody(slide).Items);
        return new Talk(deckId, presenter, audience, new PollPanel(Page), screen, joinUrl.Value.ShouldNotBeNull());
    }

    // Moves to the question, which opens by itself.
    private async Task ArriveAsync(Talk talk)
    {
        await MoveToAsync(talk, "ArrowRight", QUESTION);
        await Expect(talk.Panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(talk.Screen.Slide.Answered).ToHaveTextAsync("0 answers");
    }

    // A tap per idea, at shares of the pad from its left and its top. Each tap goes on to the next idea by itself.
    private async Task PlaceAsync(Phone phone, (double Across, double Down)[] places)
    {
        var input = new GuestGridInput(phone.Page);
        var pad = new PlacePad(phone.Page);
        await Expect(pad.Surface).ToHaveAttributeAsync("aria-disabled", "false", new() { Timeout = PUSH_TIMEOUT });
        for (var idea = 0; idea < places.Length; idea++)
        {
            await Expect(input.Idea).ToHaveTextAsync(IDEAS[idea]);
            await Expect(phone.Card.Send).ToBeDisabledAsync();
            var box = await BoxAsync(pad.Box);
            await pad.Box.TapAsync(new() { Position = new() { X = (float)(places[idea].Across * box.Width), Y = (float)(places[idea].Down * box.Height) } });
            await Expect(input.Marks).ToHaveCountAsync(idea + 1);
        }
        await phone.Card.Send.TapAsync();
        await Expect(phone.Card.Sent).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
    }

    // Presses Tab, or Shift+Tab, until the control has the focus. It fails when the keyboard can't reach it.
    private static async Task TabToAsync(IPage page, ILocator control, bool back = false)
    {
        for (var press = 0; press < 30; press++)
        {
            await page.Keyboard.PressAsync(back ? "Shift+Tab" : "Tab");
            if (await control.EvaluateAsync<bool>("e => e === document.activeElement"))
            {
                return;
            }
        }
        throw new AssertionException($"The keyboard never reached {control}.");
    }

    // A finger's swipe, as raw touch events the browser scrolls by. The stamps say the finger moved slowly and rested
    // before it lifted, so the card doesn't fling on: it stands still when this returns. Playwright has no swipe.
    private static async Task SwipeUpAsync(IPage page, double x, double y, double distance)
    {
        var session = await page.Context.NewCDPSessionAsync(page);
        var at = TimeProvider.System.GetUtcNow().ToUnixTimeMilliseconds() / 1000.0;

        async Task TouchAsync(string type, double to)
        {
            at += 0.1;
            object[] points = type == "touchEnd" ? [] : [new { x, y = to }];
            await session.SendAsync("Input.dispatchTouchEvent", new Dictionary<string, object> { ["type"] = type, ["touchPoints"] = points, ["timestamp"] = at });
        }

        await TouchAsync("touchStart", y);
        for (var step = 1; step <= 10; step++)
        {
            await TouchAsync("touchMove", y - (distance * step / 10));
        }
        await TouchAsync("touchMove", y - distance);
        await TouchAsync("touchEnd", y - distance);
        await session.DetachAsync();
    }

    private static async Task<LocatorBoundingBoxResult> BoxAsync(ILocator of) => (await of.BoundingBoxAsync()).ShouldNotBeNull();

    // Where the middle of one box stands in another, as shares of its width and height from the left and the top.
    private static async Task<(double Across, double Down)> ShareOfAsync(ILocator of, ILocator within)
    {
        var (inner, outer) = (await BoxAsync(of), await BoxAsync(within));
        return ((inner.X + (inner.Width / 2) - outer.X) / outer.Width, (inner.Y + (inner.Height / 2) - outer.Y) / outer.Height);
    }

    // As JoinAsync, with the phone watched from before it opens the link.
    private static async Task<Phone> JoinWatchedAsync(IBrowserContext context, Talk talk, Heard heard)
    {
        heard.Watch(context);
        return await JoinAsync(context, talk);
    }

    // Taps the field, types and taps Send.
    private async Task GuessAsync(Phone phone, int guess)
    {
        var input = new GuestGuessInput(phone.Page);
        await Expect(input.Field).ToBeEditableAsync(new() { Timeout = PUSH_TIMEOUT });
        await input.Field.TapAsync();
        await phone.Page.Keyboard.TypeAsync($"{guess}");
        await Expect(phone.Card.Send).ToBeEnabledAsync();
        await phone.Card.Send.TapAsync();
        await Expect(phone.Card.Sent).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
    }

    // A number as it is written, with or without a mark or a space between its groups.
    private static bool Holds(string text, int number)
    {
        var digits = number.ToString("D9", CultureInfo.InvariantCulture);
        return Regex.IsMatch(text, $@"{digits[..3]}\D?{digits[3..6]}\D?{digits[6..]}");
    }

    private static string WithoutTheSettingsAnswer(string json)
        => Regex.Replace(json, "(\"settings\":\\{[^{}]*?),\"answer\":\\d+", "$1");

    // A white picture with a black ring on the landmark, drawn by the browser.
    private async Task<byte[]> DrawPictureAsync(int width, int height, double across, double down)
    {
        await using var context = await Browser.NewContextAsync(new() { ViewportSize = new() { Width = width, Height = height } });
        var page = await context.NewPageAsync();
        await page.SetContentAsync($"""
            <body style="margin:0;background:#fff">
              <div style="position:absolute;left:{across * width - 30}px;top:{down * height - 30}px;width:40px;height:40px;border:10px solid #000;border-radius:50%"></div>
            </body>
            """);
        return await page.ScreenshotAsync();
    }

    // upload_image, then the bytes to its one-time address; returns the id for an image slot.
    private static async Task<string> UploadPictureAsync(McpClient agent, string deck, byte[] png)
    {
        var upload = await AgentSeed.CallAsync(agent, "upload_image", new() { ["deck"] = deck, ["name"] = "plan.png", ["contentType"] = "image/png" });
        using var http = new HttpClient();
        using var content = new ByteArrayContent(png);
        content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        using var response = await http.PutAsync(upload.GetProperty("uploadUrl").GetString(), content);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        return upload.GetProperty("image").GetString().ShouldNotBeNull();
    }

    // Every response a page got, whatever its path, and every hub message.
    private sealed class Heard
    {
        private readonly ConcurrentQueue<Task<string>> _responses = new();

        private readonly ConcurrentQueue<Task<string>> _documents = new();

        private readonly ConcurrentQueue<string> _frames = new();

        private readonly TaskCompletionSource _closedView = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public IReadOnlyCollection<string> Frames => _frames;

        public void Watch(IPage page)
        {
            page.Response += (_, response) => Add(response);
            WatchHub(page);
        }

        // Responses are watched on the context, so none can slip in before a page has its own watch.
        public void Watch(IBrowserContext context)
        {
            context.Response += (_, response) => Add(response);
            context.Page += (_, page) => WatchHub(page);
        }

        // Done once a read of the poll that says it is closed has arrived, body and all.
        public async Task ClosedViewAsync()
        {
            var read = _closedView.Task;
            (await Task.WhenAny(read, Task.Delay(TimeSpan.FromMilliseconds(PUSH_TIMEOUT))) == read)
                .ShouldBeTrue("The phone never read a view that says the poll is closed.");
        }

        public async Task<IReadOnlyList<string>> DocumentsAsync() => await Task.WhenAll(_documents.ToArray());

        public async Task<IReadOnlyList<string>> ResponsesAsync() => await Task.WhenAll(_responses.ToArray());

        public async Task<IReadOnlyList<string>> AllAsync() => [.. await ResponsesAsync(), .. _frames];

        private void WatchHub(IPage page)
            => page.WebSocket += (_, socket) => socket.FrameReceived +=
                (_, frame) => _frames.Enqueue(frame.Text ?? Encoding.UTF8.GetString(frame.Binary ?? []));

        // A 204 and a redirect have no body, and pictures and fonts aren't text (an SVG is). Any other body that can't be
        // read fails the test.
        private void Add(IResponse response)
        {
            var type = response.Headers.GetValueOrDefault("content-type", "");
            var binary = type.StartsWith("font/", StringComparison.Ordinal)
                || (type.StartsWith("image/", StringComparison.Ordinal) && !type.StartsWith("image/svg", StringComparison.Ordinal));
            if (binary || response.Status is 204 or (>= 300 and < 400))
            {
                return;
            }
            var body = ReadAsync(response);
            _responses.Enqueue(body);
            if (response.Request.ResourceType == "document")
            {
                _documents.Enqueue(body);
            }
        }

        private async Task<string> ReadAsync(IResponse response)
        {
            var text = await response.TextAsync();
            // A guest's read is /{lang}/api/join/{code}/poll.
            if (new Uri(response.Url).AbsolutePath.EndsWith("/poll", StringComparison.Ordinal) && text.Contains("\"phase\":\"closed\"", StringComparison.Ordinal))
            {
                _closedView.TrySetResult();
            }
            return text;
        }
    }
}
