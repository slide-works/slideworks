using ModelContextProtocol.Client;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// The quick word cloud and short text (SW-619 C11) on the real app, started with the presenter's keys and answered on a
// phone. The deck is two quote slides, as in Sw619QuickPollJourneyTests. Every step waits on what the screens show.
public class Sw619QuickOpenJourneyTests : AcceptanceTest
{
    private const int SLIDES = 2;

    // The first assertion after a hub push waits as long as the repo's other journeys wait for a pushed frame.
    private const float PUSH_TIMEOUT = 15_000;

    // Criteria: P and 7 start a word cloud; two guests' words fill the big screen and the panel, the same word counted
    // once with two; Hide takes a word off the screen; the next slide takes the cloud off every screen, and a word a
    // guest had typed but not sent is never sent.
    [Test]
    public async Task QuickWordCloud_WhenGuestsSendWords_ShouldFillTheRoomAndCloseOnTheNextSlide()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var talk = await PresentAsync(agent, "Quick words");
        await using var firstPhone = await PollJourney.OpenPhoneContextAsync(Browser);
        var (first, firstCard) = await JoinAsync(firstPhone, talk.JoinUrl);
        await using var secondPhone = await PollJourney.OpenPhoneContextAsync(Browser);
        var (_, secondCard) = await JoinAsync(secondPhone, talk.JoinUrl);
        var sends = new List<string>();
        first.Root.Page.Request += (_, request) =>
        {
            if (request.Method != "GET" && request.Url.EndsWith("/words", StringComparison.Ordinal))
            {
                sends.Add(request.Url);
            }
        };
        var presenter = talk.Presenter;
        var panel = new QuickPollPanel(Page);
        var screen = new QuickPollOverlay(talk.Audience.Slide(1));

        await presenter.PressAsync("p");
        await Expect(presenter.AskMenu).ToBeVisibleAsync();
        await presenter.PressAsync("7");

        await Expect(panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Kind).ToHaveTextAsync("Quick poll · One word or a few", new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.Cloud).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.OpenQuestion).ToHaveTextAsync("Answer the presenter’s question");
        await Expect(secondCard.Cloud).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        await firstCard.OpenInputs.Nth(0).FillAsync("Coffee");
        await firstCard.OpenSubmit.ClickAsync();
        await Expect(firstCard.OpenMine).ToContainTextAsync("Coffee");
        await secondCard.OpenInputs.Nth(0).FillAsync("coffee");
        await secondCard.OpenInputs.Nth(1).FillAsync("Tea");
        await secondCard.OpenSubmit.ClickAsync();
        await Expect(secondCard.OpenMine).ToContainTextAsync("Tea");

        await Expect(screen.Word).ToHaveCountAsync(2, new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Words).ToContainTextAsync("Coffee");
        await Expect(screen.Words).ToContainTextAsync("Tea");
        await Expect(panel.Entry).ToHaveCountAsync(2, new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.EntryWith("Coffee")).ToContainTextAsync("2");

        await panel.ToggleOf("Tea").ClickAsync();

        await Expect(screen.Word).ToHaveTextAsync(["Coffee"], new() { Timeout = PUSH_TIMEOUT });

        await firstCard.OpenInputs.Nth(0).FillAsync("Choco");
        await Expect(firstCard.OpenInputs.Nth(0)).ToHaveValueAsync("Choco");
        sends.Count.ShouldBe(1, "the collector saw the one word that was sent");

        await Talks.MoveToAsync(presenter, talk.Audience, SLIDES, "ArrowRight", 2, PUSH_TIMEOUT);

        // The overlay, the panel and both cards were on screen just above.
        var anySlide = new QuickPollOverlay(talk.Audience.Root);
        await Expect(anySlide.Card).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.QuickPollPanel).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(first.ActivityWaiting).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.Cloud).ToHaveCountAsync(0);
        await Expect(secondCard.Cloud).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(firstCard.OpenError).ToHaveCountAsync(0);
        sends.Count.ShouldBe(1, "the half-typed word is not sent");

        // What was kept: the word that was sent, with both guests' copies; not the hidden one, nor the half-typed one.
        var results = await AgentSeed.CallAsync(agent, "get_poll_results", new() { ["deck"] = talk.DeckId });
        var words = results.GetProperty("quickPolls")[0].GetProperty("rounds")[0].GetProperty("words");
        words.EnumerateArray()
            .Select(word => (word.GetProperty("text").GetString(), word.GetProperty("count").GetInt32()))
            .ShouldBe([("Coffee", 2)]);
    }

    // Criteria: P and 8 start a short text; a guest's answer shows on the big screen; the closed one is saved with a
    // question typed then, waits for the talk to end and is then an open-question slide after the one it was asked on.
    [Test]
    public async Task QuickShortText_WhenSaved_ShouldBeASlideAfterTheTalk()
    {
        const string question = "What should we try next?";
        const string answer = "Pair on the release notes";
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var talk = await PresentAsync(agent, "Quick text");
        await using var phoneContext = await PollJourney.OpenPhoneContextAsync(Browser);
        var (_, card) = await JoinAsync(phoneContext, talk.JoinUrl);
        var presenter = talk.Presenter;
        var panel = new QuickPollPanel(Page);
        var screen = new QuickPollOverlay(talk.Audience.Slide(1));

        await presenter.PressAsync("p");
        await Expect(presenter.AskMenu).ToBeVisibleAsync();
        await presenter.PressAsync("8");

        await Expect(card.Text).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await card.OpenInputs.FillAsync(answer);
        await card.OpenSubmit.ClickAsync();

        await Expect(card.OpenMine).ToContainTextAsync(answer);
        await Expect(screen.Answer).ToContainTextAsync([answer], new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Entry).ToContainTextAsync([answer], new() { Timeout = PUSH_TIMEOUT });

        await panel.Close.ClickAsync();
        await Expect(screen.State).ToHaveTextAsync("Closed · final result", new() { Timeout = PUSH_TIMEOUT });
        await panel.Save.ClickAsync();
        await panel.SaveQuestion.FillAsync(question);
        await panel.SaveConfirm.ClickAsync();

        await Expect(panel.Root).ToContainTextAsync("Saved. It becomes a slide after slide 1 when the talk ends.", new() { Timeout = PUSH_TIMEOUT });

        await presenter.Live.End.ClickAsync();
        await Expect(presenter.Live.GoLive).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        var deckPage = new DeckPage(Page);
        var saved = new QuickPollsCard(Page);
        await Page.GotoAsync(DeckPage.PathFor(talk.DeckId));
        // The card keeps what the poll asked, which was nothing: the question typed on saving is the slide's.
        await Expect(saved.Question).ToHaveTextAsync(["No question typed"]);
        await Expect(saved.Saved).ToContainTextAsync(["Now slide 2"]);
        await Expect(deckPage.Thumbnails).ToHaveCountAsync(SLIDES + 1);

        var deck = await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = talk.DeckId });
        var slides = deck.GetProperty("slides").EnumerateArray().ToList();
        slides.Select(slide => slide.GetProperty("layout").GetString()).ShouldBe(["quote", "open-text", "quote"]);
        slides[1].GetProperty("slots").GetProperty("question").GetString().ShouldBe(question);
    }

    // Sam's deck over MCP, presented: the presenter window joined and live, the audience window beside it, both on slide 1.
    private async Task<Talk> PresentAsync(McpClient agent, string title)
    {
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
        var deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
        await AgentSeed.AddQuotesAsync(TestUser.Sam, deckId, "Start small.", "Ship it.");

        var presenter = await PollJourney.OpenPresenterAsync(Page, deckId);
        await Expect(presenter.Count).ToHaveTextAsync($"1 / {SLIDES}");
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinUrlRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinUrlRead.Status.ShouldBe(200, joinUrlRead.Body);

        var audienceTab = await Context.NewPageAsync();
        var audience = await Talks.OpenAudienceAsync(Page, audienceTab, presenter, deckId);
        await Page.BringToFrontAsync();
        return new Talk(deckId, presenter, audience, joinUrlRead.Value.ShouldNotBeNull());
    }

    private async Task<(GuestPage Guest, GuestQuickCard Card)> JoinAsync(IBrowserContext context, string joinUrl)
    {
        var page = await context.NewPageAsync();
        var guest = await Talks.FollowAsync(page, joinUrl);
        await Expect(guest.ActivityWaiting).ToBeVisibleAsync();
        return (guest, new GuestQuickCard(page));
    }

    private sealed record Talk(string DeckId, PresenterPage Presenter, PlayerPage Audience, string JoinUrl);
}
