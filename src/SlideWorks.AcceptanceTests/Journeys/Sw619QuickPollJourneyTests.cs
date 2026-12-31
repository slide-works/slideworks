using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// Ask the room (SW-619) on the real app: a quick poll from the presenter's key, or the phone remote, to a guest's phone
// and the big screen and back. Sam's deck is two quote slides, so neither has a question of its own. Sam presents from
// the presenter window (the test's Page) with the audience window, the big screen, as a second tab; the guest is its own
// browser context at phone size. Every step waits on what the screens show.
public class Sw619QuickPollJourneyTests : AcceptanceTest
{
    private const int SLIDES = 2;

    // The first assertion after a hub push waits as long as the repo's other journeys wait for a pushed frame.
    private const float PUSH_TIMEOUT = 15_000;

    // Just past the time the remote's strip ignores taps for after it appears.
    private const long PAST_THE_TAP_GUARD_MS = 600;

    // Criteria: P and 1 start a Yes / No poll that shows on the big screen, in the Now preview, in the panel and on the
    // guest's phone; a tap is counted; a reloaded big screen gets its overlay back and a reloaded phone still has the
    // answer marked; the next slide takes the poll off every screen, and coming back doesn't reopen it.
    [Test]
    public async Task QuickPoll_WhenStartedByKey_ShouldReachTheRoomAndCloseOnTheNextSlide()
    {
        var talk = await PresentAsync("Quick by key");
        await using var phoneContext = await PollJourney.OpenPhoneContextAsync(Browser);
        var (guest, card) = await JoinAsync(phoneContext, talk.JoinUrl);
        var presenter = talk.Presenter;
        var panel = new QuickPollPanel(Page);
        var screen = new QuickPollOverlay(talk.Audience.Slide(1));
        await Expect(guest.ActivityWaiting).ToBeVisibleAsync();
        await Expect(presenter.AskTheRoom).ToBeEnabledAsync();

        await presenter.PressAsync("p");
        await Expect(presenter.AskMenu).ToBeVisibleAsync();
        await presenter.PressAsync("1");

        await Expect(panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.AskMenu).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync($"1 / {SLIDES}");
        await Expect(screen.Card).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Kind).ToHaveTextAsync("Quick poll · Pick one");
        await Expect(screen.State).ToHaveTextAsync("Open");
        await Expect(presenter.NowQuickPoll).ToBeVisibleAsync();
        await Expect(card.Choice).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Question).ToHaveTextAsync("Answer the presenter’s question");
        await Expect(card.Option(0)).ToBeEnabledAsync();

        await card.Option(0).ClickAsync();

        await Expect(card.Sent).ToBeVisibleAsync();
        await Expect(card.You(0)).ToBeVisibleAsync();
        await Expect(screen.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Percent(0)).ToHaveTextAsync("100%");
        await Expect(screen.Percent(1)).ToHaveTextAsync("0%");
        await Expect(panel.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });

        await talk.Audience.Root.Page.ReloadAsync();

        await Expect(screen.Card).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Percent(0)).ToHaveTextAsync("100%");

        await guest.Root.Page.ReloadAsync();

        await Expect(card.You(0)).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Option(0)).ToBeCheckedAsync();
        await Expect(card.Option(1)).Not.ToBeCheckedAsync();

        await Page.BringToFrontAsync();
        await Talks.MoveToAsync(presenter, talk.Audience, SLIDES, "ArrowRight", 2, PUSH_TIMEOUT);

        // The overlay, the panel and the card were all on screen just above.
        var anySlide = new QuickPollOverlay(talk.Audience.Root);
        await Expect(anySlide.Card).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(anySlide.Small).ToHaveCountAsync(0);
        await Expect(presenter.QuickPollPanel).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.NowQuickPoll).ToHaveCountAsync(0);
        await Expect(guest.ActivityWaiting).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Choice).ToHaveCountAsync(0);

        await Talks.MoveToAsync(presenter, talk.Audience, SLIDES, "ArrowLeft", 1, PUSH_TIMEOUT);

        await Expect(presenter.AskTheRoom).ToBeEnabledAsync();
        await Expect(presenter.QuickPollPanel).ToHaveCountAsync(0);
        await Expect(anySlide.Card).ToHaveCountAsync(0);
        await Expect(card.Choice).ToHaveCountAsync(0);
    }

    // Criteria: a Number started from the phone remote keeps its results off the big screen while guests answer, and
    // Reveal on the remote shows them. A guest's phone never shows a number's results.
    [Test]
    public async Task QuickPoll_WhenStartedFromTheRemote_ShouldShowHiddenResultsOnlyAfterReveal()
    {
        var talk = await PresentAsync("Quick from remote");
        await using var phoneContext = await PollJourney.OpenPhoneContextAsync(Browser);
        var (guest, card) = await JoinAsync(phoneContext, talk.JoinUrl);
        var screen = new QuickPollOverlay(talk.Audience.Slide(1));
        var panel = new QuickPollPanel(Page);

        var options = ContextOptions();
        options.ViewportSize = new ViewportSize { Width = 390, Height = 844 };
        options.IsMobile = true;
        options.HasTouch = true;
        await using var remoteContext = await Browser.NewContextAsync(options);
        var remotePage = await remoteContext.NewPageAsync();
        await SignIn.AsAsync(remotePage, TestUser.Sam);
        // The strip ignores taps for a moment after it appears, which the test steps past on the page's own clock.
        await remotePage.Clock.InstallAsync();
        var speaker = new SpeakerPage(remotePage);
        var sheet = new QuickPollSheet(remotePage);
        var strip = new QuickPollStrip(remotePage);
        await speaker.GotoAsync(talk.DeckId);
        await speaker.IsLiveAsync();
        await Expect(speaker.Count).ToHaveTextAsync($"1 / {SLIDES}");

        await speaker.AskTheRoom.ClickAsync();
        await sheet.Preset("number").ClickAsync();

        await Expect(strip.Root).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(sheet.Root).ToHaveCountAsync(0);
        await Expect(panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Card).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.HiddenNote).ToBeVisibleAsync();
        await Expect(card.Number).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        await card.Input.FillAsync("42");
        await card.Send.ClickAsync();

        await Expect(card.Sent).ToBeVisibleAsync();
        await Expect(screen.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.HiddenNote).ToBeVisibleAsync();
        await Expect(screen.Middle).ToHaveCountAsync(0);
        await Expect(screen.Bins).ToHaveCountAsync(0);
        if (await strip.Fold.GetAttributeAsync("aria-expanded") == "false")
        {
            await strip.Fold.ClickAsync();
        }
        await Expect(strip.Result).ToContainTextAsync("hidden from the room");

        await remotePage.Clock.RunForAsync(PAST_THE_TAP_GUARD_MS);
        await strip.Reveal.ClickAsync();

        await Expect(screen.Middle).ToHaveTextAsync("Middle answer: 42", new() { Timeout = PUSH_TIMEOUT });
        await Expect(screen.Bins).ToHaveCountAsync(1);
        await Expect(screen.HiddenNote).ToHaveCountAsync(0);
        await Expect(strip.Reveal).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Result).Not.ToContainTextAsync("hidden from the room");
        await Expect(card.Results).ToHaveCountAsync(0);
        await Expect(guest.Root).ToBeVisibleAsync();
    }

    // Sam's deck over MCP, presented: the presenter window joined and live, the audience window beside it, both on slide 1.
    private async Task<Talk> PresentAsync(string title)
    {
        string deckId;
        await using (var agent = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
            deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
            foreach (var quote in new[] { "Start small.", "Ship it." })
            {
                await AgentSeed.CallAsync(agent, "add_slide", new() { ["deck"] = deckId, ["layout"] = "quote", ["slots"] = new { quote, attribution = "Sam Rivera" } });
            }
        }

        await SignIn.AsAsync(Page, TestUser.Sam);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(deckId);
        await presenter.IsLiveAsync();
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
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

    private static async Task<(GuestPage Guest, GuestQuickCard Card)> JoinAsync(IBrowserContext context, string joinUrl)
    {
        var page = await context.NewPageAsync();
        var guest = await Talks.FollowAsync(page, joinUrl);
        return (guest, new GuestQuickCard(page));
    }

    private sealed record Talk(string DeckId, PresenterPage Presenter, PlayerPage Audience, string JoinUrl);
}
