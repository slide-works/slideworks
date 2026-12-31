using System.Text.Json;
using System.Text.RegularExpressions;
using ModelContextProtocol.Client;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// "Save as slide" for a quick poll (SW-619 C9), on the real app. The presenter's quick polls are started, closed and saved
// over HTTP with the presenter window's session; a guest answers each on a phone, and the slides are read back with
// get_deck and on the deck page.
public class Sw619SavedQuickPollJourneyTests : AcceptanceTest
{
    private const string FIRST = "Shall we ship on Friday?";
    private const string SECOND = "Do we keep the daily standup?";

    // Two polls asked on slide 2 and saved during the talk, the later one first, only wait. The end of the talk adds both
    // right after slide 2, in the order they were asked, and a deck page left open shows it without a reload. The first of
    // them then opens on arrival in the next talk and takes an answer.
    [Test]
    public async Task SavedQuickPoll_WhenTheTalkEnds_ShouldBeASlideAfterTheOneItWasAskedOn()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deck = await CreateDeckAsync(agent);
        var presenter = await PollJourney.OpenPresenterAsync(Page, deck);
        var joinUrl = await GoLiveAsync(deck);
        await presenter.PressAsync("ArrowRight");
        await Expect(presenter.Count).ToHaveTextAsync("2 / 3");

        // The deck page, open beside the talk: it has read the quick polls, and draws no card for a talk still going.
        var deckTab = await Page.Context.NewPageAsync();
        var deckPage = new DeckPage(deckTab);
        var card = new QuickPollsCard(deckTab);
        await deckTab.RunAndWaitForResponseAsync(
            () => deckTab.GotoAsync(DeckPage.PathFor(deck)),
            response => response.Url.EndsWith($"/api/decks/{deck}/quick-polls", StringComparison.Ordinal) && response.Status == 200);
        await Expect(deckPage.Thumbnails).ToHaveCountAsync(3);
        await Expect(card.Root).ToHaveCountAsync(0);

        await using var phone = await PollJourney.OpenPhoneContextAsync(Browser);
        var guestPage = await phone.NewPageAsync();
        await Talks.FollowAsync(guestPage, joinUrl);
        var quick = new GuestQuickCard(guestPage);
        var first = await AskAsync(deck, quick, FIRST);
        var second = await AskAsync(deck, quick, SECOND);

        foreach (var id in new[] { second, first })
        {
            var saved = await PostAsync($"/api/decks/{deck}/quick-polls/{id}/save", new { });
            saved.GetProperty("saved").GetString().ShouldBe("waiting");
            saved.GetProperty("savedSlide").ValueKind.ShouldBe(JsonValueKind.Null);
        }
        (await SlidesAsync(agent, deck)).Count.ShouldBe(3, "a save during the talk only marks the poll");

        await EndTalkAsync(deck);

        // The open deck page, with no reload.
        await Expect(card.Rows).ToHaveCountAsync(2);
        await Expect(card.Question).ToHaveTextAsync([FIRST, SECOND]);
        await Expect(card.Saved).ToHaveTextAsync([new Regex("Now slide 3$"), new Regex("Now slide 4$")]);
        await Expect(card.Save).ToHaveCountAsync(0);
        await Expect(deckPage.Thumbnails).ToHaveCountAsync(5);

        var slides = await SlidesAsync(agent, deck);
        slides.Select(slide => slide.GetProperty("layout").GetString()).ShouldBe(["quote", "quote", "poll", "poll", "quote"]);
        slides[2].GetProperty("slots").GetProperty("question").GetString().ShouldBe(FIRST);
        slides[2].GetProperty("slots").GetProperty("options").EnumerateArray().Select(option => option.GetString()).ShouldBe(["Yes", "No"]);
        slides[3].GetProperty("slots").GetProperty("question").GetString().ShouldBe(SECOND);

        // The next talk: the new slide is a working poll, opened by arriving on it.
        await deckTab.CloseAsync();
        await presenter.GotoAsync(deck);
        await presenter.IsLiveAsync();
        var nextJoinUrl = await GoLiveAsync(deck);
        // The presentation still stands on slide 2, where the last talk left it, and the audience window has to open on slide 1.
        await Expect(presenter.Count).ToHaveTextAsync("2 / 5");
        await presenter.JumpToAsync(1);
        await Expect(presenter.Count).ToHaveTextAsync("1 / 5");
        var audience = await Talks.OpenAudienceAsync(Page, await Page.Context.NewPageAsync(), presenter, deck);
        await presenter.JumpToAsync(3);
        await Expect(presenter.Count).ToHaveTextAsync("3 / 5");
        await Expect(audience.Layer(3)).ToHaveAttributeAsync("data-active", "true");
        var panel = new PollPanel(Page);
        var screen = new PollSlide(audience.Slide(3));
        await Expect(panel.State).ToHaveTextAsync("Open");
        await Expect(screen.Question).ToHaveTextAsync(FIRST);

        await using var nextPhone = await PollJourney.OpenPhoneContextAsync(Browser);
        var nextPage = await nextPhone.NewPageAsync();
        await Talks.FollowAsync(nextPage, nextJoinUrl);
        var poll = new GuestPollCard(nextPage);
        await Expect(poll.Question).ToHaveTextAsync(FIRST);
        await poll.Option(0).ClickAsync();
        await Expect(poll.Sent).ToBeVisibleAsync();
        await Expect(panel.Answered).ToHaveTextAsync("1 answer");
        await Expect(screen.Answered).ToHaveTextAsync("1 answer");
    }

    // A rating asked with no question: after the talk the deck page's Save as slide asks for one first, refuses a blank
    // one, and adds the slide at once, which a reload still shows.
    [Test]
    public async Task DeckPage_WhenAPollHadNoQuestion_ShouldAskForOneAndSaveIt()
    {
        const string typed = "How was the demo?";
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deck = await CreateDeckAsync(agent);
        await SignIn.AsAsync(Page, TestUser.Sam);
        var joinUrl = await GoLiveAsync(deck);

        await using var phone = await PollJourney.OpenPhoneContextAsync(Browser);
        var guestPage = await phone.NewPageAsync();
        await Talks.FollowAsync(guestPage, joinUrl);
        var quick = new GuestQuickCard(guestPage);
        var started = await PostAsync($"/api/decks/{deck}/quick-polls", new { slide = 1, preset = "rating" });
        var id = started.GetProperty("poll").GetProperty("quick").GetProperty("id").GetString().ShouldNotBeNull();
        await Expect(quick.Rating).ToBeVisibleAsync();
        await quick.Star(4).ClickAsync();
        await Expect(quick.Sent).ToBeVisibleAsync();
        await PostAsync($"/api/decks/{deck}/quick-polls/{id}/close", new { });
        await EndTalkAsync(deck);

        var deckPage = new DeckPage(Page);
        var card = new QuickPollsCard(Page);
        await Page.GotoAsync(DeckPage.PathFor(deck));
        await Expect(deckPage.Thumbnails).ToHaveCountAsync(3);
        await Expect(card.Rows).ToHaveCountAsync(1);
        await Expect(card.Question).ToHaveTextAsync("No question typed");
        await Expect(card.Details).ToContainTextAsync("asked on slide 1 · 1 answer");

        await card.Save.ClickAsync();
        await Expect(card.Input).ToBeFocusedAsync();
        await card.Confirm.ClickAsync();
        await Expect(card.Blank).ToBeVisibleAsync();
        (await SlidesAsync(agent, deck)).Count.ShouldBe(3, "a blank question saves nothing");
        await card.Input.FillAsync(typed);
        await card.Confirm.ClickAsync();

        await Expect(card.Saved).ToHaveTextAsync(new Regex("Now slide 2$"));
        await Expect(card.Form).ToHaveCountAsync(0);
        await Expect(deckPage.Thumbnails).ToHaveCountAsync(4);
        await Page.ReloadAsync();
        await Expect(card.Saved).ToHaveTextAsync(new Regex("Now slide 2$"));
        await Expect(card.Save).ToHaveCountAsync(0);

        var slide = (await SlidesAsync(agent, deck))[1];
        slide.GetProperty("layout").GetString().ShouldBe("scales");
        slide.GetProperty("slots").GetProperty("question").GetString().ShouldBe(typed);
        slide.GetProperty("slots").GetProperty("statements").EnumerateArray().Select(statement => statement.GetString()).ShouldBe(["Rating"]);
    }

    // Three quote slides.
    private static async Task<string> CreateDeckAsync(McpClient agent)
    {
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Saved quick polls {Guid.NewGuid():N}" });
        var deck = created.GetProperty("deck").GetString().ShouldNotBeNull();
        await AgentSeed.AddQuotesAsync(TestUser.Sam, deck, "Start small.", "Ship often.", "Listen first.");
        return deck;
    }

    private static async Task<IReadOnlyList<JsonElement>> SlidesAsync(McpClient agent, string deck)
    {
        var read = await AgentSeed.CallAsync(agent, "get_deck", new() { ["deck"] = deck });
        return read.GetProperty("slides").EnumerateArray().ToList();
    }

    // Asks a Yes / No quick poll on slide 2, has the guest answer it, and closes it. Returns its id.
    private async Task<string> AskAsync(string deck, GuestQuickCard quick, string question)
    {
        var started = await PostAsync($"/api/decks/{deck}/quick-polls", new { slide = 2, preset = "yesNo", question });
        var id = started.GetProperty("poll").GetProperty("quick").GetProperty("id").GetString().ShouldNotBeNull();
        await Expect(quick.Question).ToHaveTextAsync(question);
        await quick.Option(0).ClickAsync();
        await Expect(quick.Sent).ToBeVisibleAsync();
        await PostAsync($"/api/decks/{deck}/quick-polls/{id}/close", new { });
        return id;
    }

    // Goes live with the signed-in page's session and returns the join link.
    private async Task<string> GoLiveAsync(string deck) =>
        (await PostAsync($"/api/decks/{deck}/live", null)).GetProperty("joinUrl").GetString().ShouldNotBeNull();

    private async Task EndTalkAsync(string deck)
    {
        var response = await Page.APIRequest.DeleteAsync($"/api/decks/{deck}/live", new APIRequestContextOptions { Headers = SameOrigin() });
        response.Ok.ShouldBeTrue(await response.TextAsync());
    }

    private async Task<JsonElement> PostAsync(string path, object? body)
    {
        var response = await Page.APIRequest.PostAsync(path, new APIRequestContextOptions { Headers = SameOrigin(), DataObject = body });
        response.Status.ShouldBe(200, await response.TextAsync());
        return JsonDocument.Parse(await response.TextAsync()).RootElement.Clone();
    }

    private static Dictionary<string, string> SameOrigin() => new() { ["Origin"] = AcceptanceApp.BaseUrl };
}
