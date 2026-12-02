using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.AcceptanceTests.Support;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-884's live subtitles, heard language only, on the real app and the real hub. A SignalR client stands in for Sam's phone
// (his cookie, JoinPresentation as a phone, SetCaptions, SendCaption); the presenter window, the big screen and each guest
// are real browsers, and the guests' phones are 390×844. The deck is in English and not translated, so every line reaches a
// guest as heard. The translated journey waits for the roster's real Reading in (SW-886).
public class LiveSpeechJourneyTests : AcceptanceTest
{
    private const string LINE = "Small batches ship sooner";
    private const string NEXT_LINE = "Ship the next one today";
    private const string SPEAKER = "Sam Rivera";
    private const float PUSH_TIMEOUT = 15_000;

    // The phone sends the words as they form and then the line: the guest sees the words in grey, then the final replaces
    // them as one line.
    [Test]
    public async Task EnglishGuest_WhenPartialArrives_ShouldSeeGreyWordsThenFinal()
    {
        var deckId = await CreateDeckAsync();
        var presenter = await GoLiveAsync(deckId);
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guest = await Talks.FollowAsync(await guestContext.NewPageAsync(), await JoinUrlAsync(deckId));
        var strip = new SubtitleStrip(guest.Root.Page);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await Expect(strip.Root).ToHaveCountAsync(0);

        await phone.GoLiveAsync("en");
        await Expect(strip.Root).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Lines).ToHaveCountAsync(0);
        await phone.SendPartialAsync(1, "en", "small batches ship");

        await Expect(strip.Partial).ToHaveTextAsync("small batches ship", new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Partial).ToHaveClassAsync(new Regex("sw-night-muted"));
        await Expect(strip.Lines).ToHaveCountAsync(0);

        await phone.SendFinalAsync(1, "en", LINE);

        await Expect(strip.Lines).ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Lines.First).ToHaveTextAsync(LINE);
        await Expect(strip.Partial).ToHaveCountAsync(0);
        await Expect(strip.Header).ToHaveTextAsync("Subtitles");
        await Expect(strip.NotTranslated).ToHaveCountAsync(0);
        await Expect(presenter.Captions.Root).ToHaveAttributeAsync("data-state", "live");
    }

    // The speaker's phone leaves the app: the guest's strip says subtitles paused and the presenter window's chip names who
    // left. When the phone is back and goes live, both clear and a new line shows.
    [Test]
    public async Task Guest_WhenSpeakerLeavesApp_ShouldSeePausedThenLiveAfterResume()
    {
        var deckId = await CreateDeckAsync();
        var presenter = await GoLiveAsync(deckId);
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guest = await Talks.FollowAsync(await guestContext.NewPageAsync(), await JoinUrlAsync(deckId));
        var strip = new SubtitleStrip(guest.Root.Page);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await phone.GoLiveAsync("en");
        await phone.SendFinalAsync(1, "en", LINE);
        await Expect(strip.Lines).ToHaveCountAsync(1, new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.Captions.Root).ToHaveAttributeAsync("aria-label", $"Subtitles · EN · {SPEAKER}'s phone");

        await phone.PauseAsync("leftApp", "en");

        await Expect(strip.LeftApp).ToHaveTextAsync("Subtitles paused", new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Lines).ToHaveCountAsync(0);
        await Expect(presenter.Captions.Root).ToHaveAttributeAsync("data-state", "paused");
        await Expect(presenter.Captions.Root).ToHaveAttributeAsync("aria-label", $"Paused · {SPEAKER} left the app");

        await phone.GoLiveAsync("en");
        await phone.SendFinalAsync(2, "en", NEXT_LINE);

        await Expect(strip.LeftApp).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Lines.Last).ToContainTextAsync(NEXT_LINE, new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.Captions.Root).ToHaveAttributeAsync("data-state", "live");
        await Expect(presenter.Captions.Root).ToHaveAttributeAsync("aria-label", $"Subtitles · EN · {SPEAKER}'s phone");
    }

    // The big screen shows the heard lines only while Captions is on in the live chip. On: the line still being spoken is
    // drawn in the bar over the slide (SW-1260), then its final replaces it. Off: the bar goes, and a final the guest has already read (the same send reaches the big screen) is not drawn.
    // On again: the bar is back.
    [Test]
    public async Task BigScreen_WhenCaptionsToggled_ShouldShowHeardFinalsOnlyWhileOn()
    {
        var deckId = await CreateDeckAsync();
        var presenter = await GoLiveAsync(deckId);
        var audience = await Talks.OpenAudienceAsync(Page, await Context.NewPageAsync(), presenter, deckId);
        await Page.BringToFrontAsync();
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guest = await Talks.FollowAsync(await guestContext.NewPageAsync(), await JoinUrlAsync(deckId));
        var strip = new SubtitleStrip(guest.Root.Page);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await Expect(presenter.Live.CaptionsToggle).ToHaveAttributeAsync("aria-pressed", "false");
        await phone.GoLiveAsync("en");

        await presenter.Live.CaptionsToggle.ClickAsync();
        await Expect(presenter.Live.CaptionsToggle).ToHaveAttributeAsync("aria-pressed", "true");
        await phone.SendPartialAsync(1, "en", "Welcome");

        await Expect(audience.ScreenBar).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(audience.ScreenPartial).ToHaveTextAsync("Welcome", new() { Timeout = PUSH_TIMEOUT });
        await phone.SendFinalAsync(1, "en", LINE);

        await Expect(audience.ScreenLines.Last).ToHaveTextAsync(LINE, new() { Timeout = PUSH_TIMEOUT });
        await Expect(audience.ScreenPartial).ToHaveCountAsync(0);

        await presenter.Live.CaptionsToggle.ClickAsync();
        await Expect(presenter.Live.CaptionsToggle).ToHaveAttributeAsync("aria-pressed", "false");
        await Expect(audience.ScreenBar).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
        await phone.SendFinalAsync(2, "en", NEXT_LINE);

        await Expect(strip.Lines.Last).ToHaveTextAsync(NEXT_LINE, new() { Timeout = PUSH_TIMEOUT });
        await Expect(audience.ScreenBar).ToHaveCountAsync(0);
        await Expect(audience.ScreenLines).ToHaveCountAsync(0);

        await presenter.Live.CaptionsToggle.ClickAsync();
        await Expect(presenter.Live.CaptionsToggle).ToHaveAttributeAsync("aria-pressed", "true");
        await Expect(audience.ScreenBar).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
    }

    // Sam's one-slide English deck, built the way an agent does it.
    private static Task<string> CreateDeckAsync() => GuestLanguageSeed.CreateDeckAsync("Subtitles", (agent, id) =>
        agent.AddSlideAsync(id, "quote", new { quote = LINE, attribution = SPEAKER }));

    // Sam's presenter window on the deck, live for guests. The phone joins after this, as a second device.
    private async Task<PresenterPage> GoLiveAsync(string deckId)
    {
        await SignIn.AsAsync(Page, TestUser.Sam);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(deckId);
        await presenter.IsLiveAsync();
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        return presenter;
    }

    private async Task<string> JoinUrlAsync(string deckId)
    {
        var joinRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);
        return joinRead.Value.ShouldNotBeNull();
    }
}
