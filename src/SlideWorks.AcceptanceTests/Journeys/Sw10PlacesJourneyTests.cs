using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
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
        var scrolled = await phone.Card.Scroll.EvaluateAsync<double>("e => e.scrollTop");
        scrolled.ShouldBeGreaterThan(20);
        var picture = await BoxAsync(input.Picture);
        picture.Y.ShouldBeLessThan(before.Y - 20);
        ((double)picture.Width / picture.Height).ShouldBe(600.0 / 900, 0.02);

        // The raw touch, so nothing scrolls the landmark into view first.
        var (x, y) = (picture.X + (ACROSS * picture.Width), picture.Y + (DOWN * picture.Height));
        y.ShouldBeInRange((double)card.Y, bottom);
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
}
