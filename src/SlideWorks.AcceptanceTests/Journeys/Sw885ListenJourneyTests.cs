using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.AcceptanceTests.Support;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-885's mobile web listening on the real app, the real hub and the real bundle. A SignalR client stands in for Sam's phone
// (SetCaptions, SendCaption in English); Sam's presenter window is the test's Page at 1600 px so the top bar draws Reading
// in in full; each guest is a 390×844 phone. Headless Chromium has no voices, so a guest's page gets a scripted
// speechSynthesis (FakeSpeechSynthesis) before it loads. The deck offers Thai; lines reach a Thai guest translated by the
// app's scripted translation model ("{text} [th]").
public class Sw885ListenJourneyTests : AcceptanceTest
{
    private const string SPEAKER = "Sam Rivera";
    private const string LINE = "Small batches ship sooner";
    private const string NEXT_LINE = "Ship the next one today";
    private const float PUSH_TIMEOUT = 15_000;

    // A Thai guest taps Listen, Start, and the phone reads each translated line in the Thai voice; Sam's top bar counts one
    // headphone listener for Thai and drops it when the guest stops.
    [Test]
    public async Task ThaiGuest_WhenListening_ShouldHearTranslatedLinesAndPresenterSeesOneListener()
    {
        var (presenter, joinUrl, deckId) = await GoLiveAsync();
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guestPage = await guestContext.NewPageAsync();
        var speech = await FakeSpeechSynthesis.InstallAsync(guestPage, FakeSpeechSynthesis.ThaiVoice);
        var guest = await Talks.FollowAsync(guestPage, joinUrl);
        await SwitchToThaiAsync(guest);
        var strip = new SubtitleStrip(guestPage);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await phone.GoLiveAsync("en");
        await Expect(strip.Root).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        await strip.Listen.ClickAsync();
        await Expect(strip.ListenSheet).ToBeVisibleAsync();
        await Expect(strip.VoicePicker).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.VoiceOptions).ToHaveCountAsync(1);
        await Expect(strip.ListenStart).ToBeEnabledAsync();
        await strip.ListenStart.ClickAsync();
        await Expect(strip.ListenSheet).ToHaveCountAsync(0);
        await Expect(strip.ListeningStrip).ToBeVisibleAsync();
        await Expect(strip.ListenStop).ToBeVisibleAsync();
        await Expect(presenter.ReadingInListenersDrawn).ToHaveTextAsync(["1"], new() { Timeout = PUSH_TIMEOUT });
        await Expect(presenter.ReadingInGroup).ToHaveAccessibleNameAsync(new Regex(@"Thai 1 \(1 listening\)$"));

        await phone.SendFinalAsync(1, "en", LINE);
        await speech.WaitForSpokenAsync(1, PUSH_TIMEOUT);
        await phone.SendFinalAsync(2, "en", NEXT_LINE);
        await speech.WaitForSpokenAsync(2, PUSH_TIMEOUT);
        var spoken = await speech.SpokenAsync();
        spoken.Count.ShouldBe(2);
        spoken[0].Text.ShouldContain(LINE);
        spoken[1].Text.ShouldContain(NEXT_LINE);
        spoken.ShouldAllBe(line => line.Lang == "th-TH" && line.Voice == "fake-th");

        await strip.ListenStop.ClickAsync();
        await Expect(strip.ListeningStrip).ToHaveCountAsync(0);
        await Expect(presenter.ReadingInListenersDrawn).ToHaveCountAsync(0, new() { Timeout = PUSH_TIMEOUT });
    }

    // A phone with no Thai voice: the sheet says why, Start stays off, and Keep reading subtitles closes it with the lines
    // still arriving.
    [Test]
    public async Task Guest_WhenPhoneHasNoVoice_ShouldSeeStartOffAndKeepSubtitles()
    {
        var (_, joinUrl, deckId) = await GoLiveAsync();
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guestPage = await guestContext.NewPageAsync();
        await FakeSpeechSynthesis.InstallAsync(guestPage);
        var guest = await Talks.FollowAsync(guestPage, joinUrl);
        await SwitchToThaiAsync(guest);
        var strip = new SubtitleStrip(guestPage);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await phone.GoLiveAsync("en");
        await Expect(strip.Root).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });

        await strip.Listen.ClickAsync();
        await Expect(strip.ListenSheet).ToBeVisibleAsync();
        await Expect(strip.NoVoice).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.NoVoice).ToContainTextAsync("This phone has no ไทย voice.");
        await Expect(strip.ListenStart).ToBeDisabledAsync();

        await strip.KeepReading.ClickAsync();
        await Expect(strip.ListenSheet).ToHaveCountAsync(0);
        await phone.SendFinalAsync(1, "en", LINE);
        await Expect(strip.Lines.Last).ToContainTextAsync(LINE, new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.ListeningStrip).ToHaveCountAsync(0);
    }

    // A guest who reads English while Sam speaks English gets subtitles but no Listen (D11).
    [Test]
    public async Task EnglishGuest_WhenReadingSpeakersLanguage_ShouldSeeNoListen()
    {
        var (_, joinUrl, deckId) = await GoLiveAsync();
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guestPage = await guestContext.NewPageAsync();
        await FakeSpeechSynthesis.InstallAsync(guestPage, FakeSpeechSynthesis.EnglishVoice, FakeSpeechSynthesis.ThaiVoice);
        await Talks.FollowAsync(guestPage, joinUrl);
        var strip = new SubtitleStrip(guestPage);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await phone.GoLiveAsync("en");
        await phone.SendFinalAsync(1, "en", LINE);

        await Expect(strip.Lines.Last).ToHaveTextAsync(LINE, new() { Timeout = PUSH_TIMEOUT });
        await Expect(strip.Hide).ToBeVisibleAsync();
        await Expect(strip.Listen).ToHaveCountAsync(0);
    }

    // Five lines land while the first is still being read: the guest hears the newest next and the strip says how many it
    // skipped (D9, AC6).
    [Test]
    public async Task ThaiGuest_WhenFiveLinesArriveAtOnce_ShouldSkipToNewestAndSayHowMany()
    {
        var (_, joinUrl, deckId) = await GoLiveAsync();
        await using var guestContext = await GuestLanguageSeed.OpenPhoneContextAsync(Browser, "en-US");
        var guestPage = await guestContext.NewPageAsync();
        var speech = await FakeSpeechSynthesis.InstallAsync(guestPage, FakeSpeechSynthesis.ThaiVoice);
        var guest = await Talks.FollowAsync(guestPage, joinUrl);
        await SwitchToThaiAsync(guest);
        var strip = new SubtitleStrip(guestPage);
        await using var phone = await PhoneCaptionClient.JoinAsync(TestUser.Sam, deckId);
        await phone.GoLiveAsync("en");
        await Expect(strip.Root).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await strip.Listen.ClickAsync();
        await Expect(strip.VoicePicker).ToBeVisibleAsync(new() { Timeout = PUSH_TIMEOUT });
        await strip.ListenStart.ClickAsync();
        await Expect(strip.ListeningStrip).ToBeVisibleAsync();

        await speech.HoldAsync();
        await phone.SendFinalAsync(1, "en", "Line one");
        await speech.WaitForSpokenAsync(1, PUSH_TIMEOUT);
        await phone.SendFinalAsync(2, "en", "Line two");
        await phone.SendFinalAsync(3, "en", "Line three");
        await phone.SendFinalAsync(4, "en", "Line four");
        await phone.SendFinalAsync(5, "en", "Line five");
        await Expect(strip.NextLine).ToContainTextAsync("Line five", new() { Timeout = PUSH_TIMEOUT });

        await speech.ReleaseAsync();
        await Expect(strip.SkipNote).ToHaveTextAsync("Skipped 3 lines to stay live", new() { Timeout = PUSH_TIMEOUT });
        await speech.WaitForSpokenAsync(2, PUSH_TIMEOUT);
        var spoken = await speech.SpokenAsync();
        spoken.Count.ShouldBe(2);
        spoken[0].Text.ShouldContain("Line one");
        spoken[1].Text.ShouldContain("Line five");
    }

    // Sam's one-slide English deck offering Thai, his presenter window live at 1600 px, and the join link the server gave.
    private async Task<(PresenterPage Presenter, string JoinUrl, string DeckId)> GoLiveAsync()
    {
        var deckId = await GuestLanguageSeed.CreateDeckAsync("Listen", async (agent, id) =>
        {
            await agent.AddSlideAsync(id, "quote", new { quote = LINE, attribution = SPEAKER });
            await agent.OfferThaiAsync(id);
        });
        await Page.SetViewportSizeAsync(1600, 900);
        await SignIn.AsAsync(Page, TestUser.Sam);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(deckId);
        await presenter.IsLiveAsync();
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinRead = await PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        joinRead.Status.ShouldBe(200, joinRead.Body);
        return (presenter, joinRead.Value.ShouldNotBeNull(), deckId);
    }

    private async Task SwitchToThaiAsync(GuestPage guest)
    {
        await guest.LanguageChip.ClickAsync();
        await Expect(guest.LanguageSheet).ToBeVisibleAsync();
        await guest.LanguageOption("ไทย").ClickAsync();
        await Expect(guest.LanguageSheet).ToHaveCountAsync(0);
    }
}
