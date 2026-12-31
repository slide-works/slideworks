using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// The presenter's view of a quick poll (SW-619 C3): what each preset starts with, what GET polls/{slide} gives as the deck
// changes under it, and where its save stands.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollControlTests : QuickPollActionFixture
{
    // The longest a question and a typed answer may be (C2).
    private static readonly string _longest = new('q', 120);
    private static readonly string _longestOption = new('a', 60);

    private readonly HashSet<string> _refreshFails = [];

    private static readonly object[] _presets =
    [
        new object[] { new { slide = SLIDE, preset = "yesNo", question = "  Who has tried this? " }, "Who has tried this?", "Yes|No", "live", false },
        new object[] { new { slide = SLIDE, preset = "yesNoNotSure" }, "", "Yes|No|Not sure", "live", false },
        new object[] { new { slide = SLIDE, preset = "agree" }, "", "Strongly agree|Agree|Neutral|Disagree|Strongly disagree", "live", false },
        new object[] { new { slide = SLIDE, preset = "rating" }, "", "Rating", "live", false },
        new object[] { new { slide = SLIDE, preset = "abcd", options = new[] { "Tabs", "", "Both", "" }, hideResults = true }, "", "Tabs|B|Both|D", "afterClose", true },
        new object[] { new { slide = SLIDE, preset = "number", lowest = 0, highest = 500 }, "", "", "afterClose", false },
        new object[] { new { slide = SLIDE, preset = "abcd", question = _longest, options = new[] { _longestOption, "", "", "" } }, _longest, $"{_longestOption}|B|C|D", "live", true },
    ];

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        base.ConfigurePollServices(services);
        services.Decorate<IAudienceRelay>((_, inner) => new FailingRefresh(inner, _refreshFails));
    }

    // A retry of a committed action gets wrong_phase, so nothing else would send these.
    [Test]
    public async Task Back_WhenThePhonesRefreshFails_ShouldStillSayItIsGone()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);
        _refreshFails.Add(deck.DeckId);

        (await ActAsync(deck.DeckId, quick.Id, "back")).IsSuccessStatusCode.ShouldBeFalse();

        (await RowAsync(quick.Id)).DismissedAt.ShouldNotBeNull();
        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task Start_WhenThePhonesRefreshFails_ShouldStillPublishWhatChanged()
    {
        var deck = await LiveDeckAsync();
        var replaced = await ClosedAsync(deck);
        _refreshFails.Add(deck.DeckId);

        (await StartAsync(deck.DeckId)).IsSuccessStatusCode.ShouldBeFalse();

        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, replaced.Id)]);
        Publisher.PublishedFor(deck.DeckId).ShouldBe([SLIDE]);
    }

    [TestCaseSource(nameof(_presets))]
    public async Task Start_WhenAsked_ShouldGiveThePresetsView(object body, string question, string options, string results, bool typed)
    {
        var deck = await LiveDeckAsync();

        var view = await ViewAsync(await StartAsync(deck.DeckId, body));

        view.GetProperty("question").GetString().ShouldBe(question);
        if (options != "")
        {
            string.Join('|', view.GetProperty("options").EnumerateArray().Select(o => o.GetString())).ShouldBe(options);
        }
        view.GetProperty("settings").GetProperty("results").GetString().ShouldBe(results);
        view.GetProperty("settings").GetProperty("opens").GetString().ShouldBe("manual");
        view.GetProperty("slide").GetInt32().ShouldBe(SLIDE);
        var quick = view.GetProperty("quick");
        quick.GetProperty("typed").GetBoolean().ShouldBe(typed);
        quick.GetProperty("saved").GetString().ShouldBe("none");
        var read = await ControlAsync(deck.DeckId, SLIDE);
        read.GetProperty("quick").GetProperty("id").GetString().ShouldBe(quick.GetProperty("id").GetString());
        read.GetProperty("round").GetString().ShouldBe(view.GetProperty("round").GetString());
    }

    [TestCase(0, 500)]
    [TestCase(999_999_999, 1_000_000_000)]
    public async Task Start_WhenANumberHasARange_ShouldAskWithinIt(int lowest, int highest)
    {
        var deck = await LiveDeckAsync();

        var view = await ViewAsync(await StartAsync(deck.DeckId, new { slide = SLIDE, preset = "number", lowest, highest }));

        var ask = view.GetProperty("ask");
        (ask.GetProperty("lowest").GetInt32(), ask.GetProperty("highest").GetInt32()).ShouldBe((lowest, highest));
    }

    [Test]
    public async Task Control_WhenResultsAreHidden_ShouldTellThePresenterTheRoomCannotSeeThem()
    {
        var deck = await LiveDeckAsync();
        var (_, round) = await OpenAsync(deck, hideResults: true);
        await AnswerAsync(round.Id, 2);

        var view = await ControlAsync(deck.DeckId, SLIDE);

        view.GetProperty("roomSeesCounts").GetBoolean().ShouldBeFalse();
        view.GetProperty("revealed").GetBoolean().ShouldBeFalse();
        view.GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([2, 0]);
        view.GetProperty("answered").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task Control_WhenTheSlideIsNotTheOneAskedOn_ShouldFindNothing()
    {
        var deck = await LiveDeckAsync();
        await OpenAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "Ship it");

        (await ControlAsync(deck.DeckId, SLIDE)).TryGetProperty("quick", out _).ShouldBeTrue();
        (await Client.GetAsync($"/api/decks/{deck.DeckId}/polls/3")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Control_WhenDismissed_ShouldFindNothing()
    {
        var deck = await LiveDeckAsync();
        var (quick, _) = await OpenAsync(deck);
        (await ControlAsync(deck.DeckId, SLIDE)).TryGetProperty("quick", out _).ShouldBeTrue();
        await Quick.DismissAsync(quick.Id);

        (await Client.GetAsync($"/api/decks/{deck.DeckId}/polls/{SLIDE}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Control_WhenASlideIsAddedAbove_ShouldMoveWithItsSlide()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 1);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "Ship it", position: 1);

        var view = await ControlAsync(deck.DeckId, 2);
        await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "close"));

        view.GetProperty("slide").GetInt32().ShouldBe(2);
        (await RowAsync(quick.Id)).AskedOnNumber.ShouldBe(SLIDE);
        Publisher.PublishedFor(deck.DeckId).ShouldBe([2]);
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("closed a quick poll on slide 2 with 1 answer");
    }

    [Test]
    public async Task Control_WhenTheAskedOnSlideBecomesAPoll_ShouldGiveItsOwnPollAndStillCloseTheQuickOne()
    {
        var deck = await LiveDeckAsync();
        await Rows.LayoutAsync(deck.SlideId, "qa", "{}");
        Presentations.Set(SettablePresentations.At(deck.DeckId, deck.Slide));
        var started = await ViewAsync(await StartAsync(deck.DeckId, new { slide = deck.Slide, preset = "yesNo" }));
        var quickId = Guid.Parse(started.GetProperty("quick").GetProperty("id").GetString()!);
        await Rows.LayoutAsync(deck.SlideId, "poll", JsonSerializer.Serialize(new { question = PollSeed.QUESTION, options = PollSeed.OPTIONS }));

        var own = await ControlAsync(deck.DeckId, deck.Slide);
        var closed = await ViewAsync(await ActAsync(deck.DeckId, quickId, "close"));

        own.GetProperty("question").GetString().ShouldBe(PollSeed.QUESTION);
        own.TryGetProperty("quick", out _).ShouldBeFalse();
        closed.GetProperty("quick").GetProperty("id").GetString().ShouldBe(quickId.ToString());
        (await RowAsync(quickId)).DismissedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Close_WhenTheAskedOnSlideIsDeleted_ShouldPublishNoViewOfASlide()
    {
        var deck = await LiveDeckAsync();
        var (quick, round) = await OpenAsync(deck);
        await AnswerAsync(round.Id, 1);
        await DeleteSlideAsync(deck.DeckId, SLIDE);

        await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "close"));

        Publisher.PublishedFor(deck.DeckId).ShouldBeEmpty();
        (await LatestActivityAsync(deck.DeckId)).ShouldBe("closed a quick poll on a deleted slide with 1 answer");

        await ViewAsync(await ActAsync(deck.DeckId, quick.Id, "back"));

        Gone.GoneFor(deck.DeckId).ShouldBe([(SLIDE, quick.Id)]);
    }

    [Test]
    public async Task Control_WhenSaved_ShouldSayWhereTheSaveStands()
    {
        var deck = await LiveDeckAsync();
        var quick = await ClosedAsync(deck);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var added = (await DeckSeed.AddQuoteAsync(agent, deck.DeckId, "Ship it")).GetProperty("slide").GetInt32();
        var slideId = await SlideIdAsync(deck.DeckId, added);

        (await SavedAsync(deck.DeckId)).ShouldBe("none");
        await Quick.RequestSaveAsync(quick.Id);
        (await SavedAsync(deck.DeckId)).ShouldBe("waiting");
        await Quick.SavedAsync(quick.Id, slideId);
        (await SavedAsync(deck.DeckId)).ShouldBe("slide");
        await DeleteSlideAsync(deck.DeckId, added);
        // K1 clears the request when it adds the slide; this one was only seeded.
        (await SavedAsync(deck.DeckId)).ShouldBe("waiting");
    }

    private async Task<Guid> SlideIdAsync(string deckId, int slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1).Select(s => s.Id).SingleAsync();
    }

    private async Task<string> SavedAsync(string deckId)
        => (await ControlAsync(deckId, SLIDE)).GetProperty("quick").GetProperty("saved").GetString()!;

    private async Task<JsonElement> ControlAsync(string deckId, int slide)
        => await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deckId}/polls/{slide}");

    private async Task DeleteSlideAsync(string deckId, int slide)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (isError, json) = await agent.CallToolAsync("delete_slide", new { deck = deckId, slide });
        isError.ShouldBeFalse(json.ToString());
    }

    private sealed class FailingRefresh(IAudienceRelay inner, HashSet<string> failing) : IAudienceRelay
    {
        public Task<AudienceState?> CurrentAsync(string deckId, string? language) => inner.CurrentAsync(deckId, language);

        public Task StartedAsync(string deckId) => inner.StartedAsync(deckId);

        public Task EndedAsync(string deckId) => inner.EndedAsync(deckId);

        public Task RefreshAsync(string deckId)
            => failing.Contains(deckId) ? throw new LiveUnavailableException("The refresh failed.", null) : inner.RefreshAsync(deckId);
    }
}
