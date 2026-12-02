using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-886's presenter side on the real app, the real hub and the real Reading in pump. Sam's deck goes in over MCP (two quote
// slides; Thai offered and one slide translated for the journey that has translations on). Sam's window is the test's Page,
// opened at 1600 px so the top bar draws Reading in in its full form; the audience window is a second tab and each guest a
// phone context.
public class Sw886ReadingInJourneyTests : AcceptanceTest
{
    private const string QUOTE = "Small batches ship sooner";
    private const string QUOTE_THAI = "ชุดเล็กส่งเร็วกว่า";
    private const string ATTRIBUTION = "Sam Rivera";
    private const string ATTRIBUTION_THAI = "แซม ริเวร่า";
    private const string SECOND_QUOTE = "Measure twice, cut once";
    private const int SLIDES = 2;
    private const float PUSH_TIMEOUT = 15_000;

    // Two guests join in English and the presenter's top bar counts EN 2; one switches to Thai and it reads EN 1 and ไทย 1.
    // The big screen is a window of the same live talk and never draws the counter: it is checked after the audience window
    // has followed a move, so the page is known to be up and live when its absence is asserted.
    [Test]
    public async Task ReadingIn_WhenAGuestSwitchesToThai_ShouldShowThePresenterTheCountsAndNeverTheBigScreen()
    {
        var deckId = await GuestLanguageSeed.CreateDeckAsync("Reading in Thai", async (agent, id) =>
        {
            await agent.AddSlideAsync(id, "quote", new { quote = QUOTE, attribution = ATTRIBUTION });
            await agent.AddSlideAsync(id, "quote", new { quote = SECOND_QUOTE, attribution = ATTRIBUTION });
            await agent.OfferThaiAsync(id);
            await agent.TranslateToThaiAsync(id, 1, new() { ["/quote"] = QUOTE_THAI, ["/attribution"] = ATTRIBUTION_THAI });
        });
        var (presenter, joinUrl) = await GoLiveAsync(deckId);
        var audienceTab = await Context.NewPageAsync();
        var audience = await Talks.OpenAudienceAsync(Page, audienceTab, presenter, deckId);
        await Page.BringToFrontAsync();

        await using var firstContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        await Talks.FollowAsync(await firstContext.NewPageAsync(), joinUrl);
        await using var secondContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var second = await Talks.FollowAsync(await secondContext.NewPageAsync(), joinUrl);

        await Expect(presenter.ReadingInDrawn).ToHaveTextAsync(["EN 2"], new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.ReadingInGroup).ToHaveAccessibleNameAsync("Reading in: English 2");

        await second.LanguageChip.ClickAsync();
        await Expect(second.LanguageSheet).ToBeVisibleAsync();
        await second.LanguageOption("ไทย").ClickAsync();
        await Expect(second.LanguageSheet).ToHaveCountAsync(0);

        await Expect(presenter.ReadingInDrawn).ToHaveTextAsync(["EN 1", "ไทย 1"], new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.ReadingInGroup).ToHaveAccessibleNameAsync("Reading in: English 1, Thai 1");
        await Expect(presenter.ReadingInMoreDrawn).ToHaveCountAsync(0);

        await Talks.MoveToAsync(presenter, audience, SLIDES, "ArrowRight", 2);
        await Expect(audience.Root).ToBeVisibleAsync();
        await Expect(PresenterPage.ReadingInGroupOn(audienceTab)).ToHaveCountAsync(0);
    }

    // The same live talk with translations off: a guest joins, the presenter's chip counts it, and no Reading in is drawn.
    [Test]
    public async Task ReadingIn_WhenTranslationsAreOff_ShouldNotShow()
    {
        var deckId = await GuestLanguageSeed.CreateDeckAsync("Reading in off", async (agent, id) =>
        {
            await agent.AddSlideAsync(id, "quote", new { quote = QUOTE, attribution = ATTRIBUTION });
            await agent.AddSlideAsync(id, "quote", new { quote = SECOND_QUOTE, attribution = ATTRIBUTION });
        });
        var (presenter, joinUrl) = await GoLiveAsync(deckId);

        await using var phone = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        await Talks.FollowAsync(await phone.NewPageAsync(), joinUrl);

        // The joined count shows the presenter's page is live and has heard about the guest; only then is absence meaningful.
        await Expect(presenter.Live.Count).ToHaveTextAsync("1 joined", new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.ReadingInGroup).ToHaveCountAsync(0);
    }

    // Opens the presenter window at 1600 px, goes live and returns the page object with the join link the server gave.
    private async Task<(PresenterPage Presenter, string JoinUrl)> GoLiveAsync(string deckId)
    {
        await Page.SetViewportSizeAsync(1600, 900);
        await SignIn.AsAsync(Page, TestUser.Sam);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(deckId);
        await presenter.IsLiveAsync();
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync($"1 / {SLIDES}");
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);
        return (presenter, joinRead.Value.ShouldNotBeNull());
    }
}
