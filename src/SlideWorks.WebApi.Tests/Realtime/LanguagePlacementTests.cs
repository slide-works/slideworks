using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// A guest's chosen catalogue language is their group on every live deck (SW-944 D21): offered by the deck or not, translations
// on or off. Slides the deck lacks in that language show the primary's text with the fallback note, per slide. The real hub,
// roster and feed; a guest is seated in a language through SetLanguage, never by relabelling rows. The roster's ReadingAsync
// and IQuestionLanguageEvents are the seams questions are translated through, so they are read here. Slide 1 is a quote with
// three lines (headline, quote, attribution), slide 2 a Q&A slide with one. Sam owns every deck.
[TestFixture]
[CancelAfter(60000)]
public class LanguagePlacementTests : ApiTestFixture
{
    private const string HEADLINE = "Slice it";
    private const string QUOTE = "Ship the smallest thing that works";
    private const string QUOTE_JA = "動く最小のものを出荷する";

    private readonly List<IAsyncDisposable> _connections = [];

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<SettablePresentations>().AddSingleton<IPresentations>(provider => provider.GetRequiredService<SettablePresentations>());
        services.AddSingleton<RecordingActivity>().AddSingleton<IAudienceActivity>(provider => provider.GetRequiredService<RecordingActivity>());
        services.AddSingleton<ReaderLanguageLog>().AddSingleton<IQuestionLanguageEvents>(provider => provider.GetRequiredService<ReaderLanguageLog>());
    };

    private SettablePresentations Presentations => Factory.Services.GetRequiredService<SettablePresentations>();

    private RecordingActivity Activity => Factory.Services.GetRequiredService<RecordingActivity>();

    private ReaderLanguageLog Readers => Factory.Services.GetRequiredService<ReaderLanguageLog>();

    private TranslationRowSeed Seed => new(Factory.Services);

    [TearDown]
    public async Task DisconnectAsync()
    {
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task SetLanguage_WhenDeckLacksThai_ShouldPlaceInThaiWithFallbackLines()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var guest = await JoinAsync(code);

        var state = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await MoveAsync(deck, slide: 1);
        var pushed = await NextStateAsync(guest);

        state.GetProperty("language").GetProperty("code").GetString().ShouldBe("th");
        state.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(3);
        state.GetProperty("current").GetProperty("slots").GetProperty("quote").GetString().ShouldBe(QUOTE);
        pushed.GetProperty("language").GetProperty("code").GetString().ShouldBe("th");
        pushed.GetProperty("current").GetProperty("slots").GetProperty("headline").GetString().ShouldBe(HEADLINE);
        // The seams a question is translated through see a Thai reader on a deck that has no Thai slides.
        (await ReadingAsync(deck)).ShouldContain(new ReadingInCount("th", 1));
        Readers.For(deck).ShouldBe([$"reader {deck} th"]);
    }

    [Test]
    public async Task Move_WhenGuestsReadOfferedJaAndUnofferedTh_ShouldAskTheActivityForJaOnly()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var thai = await JoinAsync(code);
        var japanese = await JoinAsync(code);
        await thai.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await japanese.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "ja");
        Activity.Clear(deck);

        await MoveAsync(deck, slide: 1);
        await NextStateAsync(thai);
        await NextStateAsync(japanese);

        Activity.Languages(deck).ShouldBe([null, null, "ja"], ignoreOrder: true);
    }

    [Test]
    public async Task SetLanguage_WhenTranslationsOff_ShouldPlaceInThaiWithAllLinesFallback()
    {
        var (deck, code) = await GoLiveAsync(await DeckAsync());
        var guest = await JoinAsync(code);

        var state = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await MoveAsync(deck, slide: 1);
        var pushed = await NextStateAsync(guest);

        state.GetProperty("language").GetProperty("code").GetString().ShouldBe("th");
        state.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(3);
        pushed.GetProperty("language").GetProperty("code").GetString().ShouldBe("th");
        pushed.GetProperty("current").GetProperty("slots").GetProperty("quote").GetString().ShouldBe(QUOTE);
        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1)]);
    }

    [Test]
    public async Task SetLanguage_WhenYue_ShouldPlaceInYueNotZhHant()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var guest = await JoinAsync(code);

        var state = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "yue");

        state.GetProperty("language").GetProperty("code").GetString().ShouldBe("yue");
        var reading = await ReadingAsync(deck);
        reading.ShouldContain(new ReadingInCount("yue", 1));
        reading.Select(count => count.Code).ShouldNotContain("zh-Hant");
        Readers.For(deck).ShouldBe([$"reader {deck} yue"]);
    }

    [Test]
    public async Task SetLanguage_WhenUnknownCode_ShouldPlaceInThePrimary()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var guest = await JoinAsync(code);

        var state = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "xx");

        state.GetProperty("language").GetProperty("code").GetString().ShouldBe("en");
        state.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(0);
        var reading = await ReadingAsync(deck);
        reading.ShouldContain(new ReadingInCount("en", 1));
        reading.Select(count => count.Code).ShouldNotContain("xx");
        Readers.For(deck).ShouldBe([$"reader {deck} en"]);
    }

    [Test]
    public async Task Move_WhenSlideTranslatedForJaButNotTh_ShouldGiveJaItsTextAndThTheNote()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var thai = await JoinAsync(code);
        var japanese = await JoinAsync(code);
        await thai.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await japanese.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "ja");

        await MoveAsync(deck, slide: 1);
        var thaiFrame = await NextStateAsync(thai);
        var japaneseFrame = await NextStateAsync(japanese);
        await MoveAsync(deck, slide: 2);
        var thaiQa = await NextStateAsync(thai);
        var japaneseQa = await NextStateAsync(japanese);

        japaneseFrame.GetProperty("current").GetProperty("slots").GetProperty("quote").GetString().ShouldBe(QUOTE_JA);
        japaneseFrame.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(0);
        thaiFrame.GetProperty("current").GetProperty("slots").GetProperty("quote").GetString().ShouldBe(QUOTE);
        thaiFrame.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(3);
        // Slide 2 has no Japanese line: per slide, both read the primary with the note for its one line.
        japaneseQa.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(1);
        thaiQa.GetProperty("language").GetProperty("fallbackLines").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task Move_WhenThaiGuestLeavesAndRejoins_ShouldBePlacedInThePrimaryUntilSetLanguage()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var first = await JoinAsync(code);
        await first.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await first.Connection.InvokeAsync("LeaveAudience", code);

        var rejoined = await first.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await MoveAsync(deck, slide: 1);
        var before = await NextStateAsync(first);
        var readingBefore = await ReadingAsync(deck);
        var after = await first.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");

        rejoined.GetProperty("language").GetProperty("code").GetString().ShouldBe("en");
        before.GetProperty("language").GetProperty("code").GetString().ShouldBe("en");
        readingBefore.ShouldBe([new ReadingInCount("en", 1)]);
        after.GetProperty("language").GetProperty("code").GetString().ShouldBe("th");
        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1)]);
    }

    [Test]
    public async Task SetLanguage_WhenSwitchedThToJaMidSlide_ShouldLeaveThGroupAndGetJaState()
    {
        var (deck, code) = await GoLiveAsync(await JaDeckAsync());
        var guest = await JoinAsync(code);
        await MoveAsync(deck, slide: 1);
        await NextStateAsync(guest);
        var inThai = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");

        var inJapanese = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "ja");
        await MoveAsync(deck, slide: 2);
        var pushed = await NextStateAsync(guest);

        inThai.GetProperty("current").GetProperty("slots").GetProperty("quote").GetString().ShouldBe(QUOTE);
        inJapanese.GetProperty("current").GetProperty("slots").GetProperty("quote").GetString().ShouldBe(QUOTE_JA);
        inJapanese.GetProperty("language").GetProperty("code").GetString().ShouldBe("ja");
        pushed.GetProperty("language").GetProperty("code").GetString().ShouldBe("ja");
        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("ja", 1)]);
        Readers.For(deck).ShouldBe([$"reader {deck} th", $"reader {deck} ja"]);
    }

    [Test]
    public async Task ReadingAsync_WhenGuestsInThAndJaOnAnUntranslatedDeck_ShouldCountBoth()
    {
        var (deck, code) = await GoLiveAsync(await DeckAsync());
        var thai = await JoinAsync(code);
        var japanese = await JoinAsync(code);

        await thai.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await japanese.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "ja");

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1), new ReadingInCount("ja", 1)], ignoreOrder: true);
    }

    private async Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deck)
        => await Factory.Services.GetRequiredService<IAudienceRoster>().ReadingAsync(deck);

    private async Task<GuestClient> JoinAsync(string code)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        return guest;
    }

    // Slide 1: a quote with a headline; slide 2: a Q&A slide with its title. Translations are off.
    private async Task<string> DeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent, "Placement talk");
        await DeckSeed.AddSlideAsync(agent, deck, "quote", JsonSerializer.Serialize(new { headline = HEADLINE, quote = QUOTE, attribution = "Sam Rivera" }));
        await DeckSeed.AddSlideAsync(agent, deck, "qa", JsonSerializer.Serialize(new { title = "Questions from the room" }));
        return deck;
    }

    // DeckAsync with translations on and Japanese the only offered language, with slide 1 fully translated and slide 2 not.
    private async Task<string> JaDeckAsync()
    {
        var deck = await DeckAsync();
        await Seed.SettingsAsync(deck, true, "en", "ja");
        await Seed.LinesAsync(deck, 1, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["ja"] = new Dictionary<string, (string Text, string From)>
            {
                ["/headline"] = ("切り分ける", HEADLINE),
                ["/quote"] = (QUOTE_JA, QUOTE),
                ["/attribution"] = ("サム・リベラ", "Sam Rivera"),
            },
        });
        return deck;
    }

    private async Task<(string Deck, string Code)> GoLiveAsync(string deck)
    {
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return (deck, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!);
    }

    private async Task MoveAsync(string deck, int slide)
    {
        var state = SettablePresentations.At(deck, slide);
        Presentations.Set(state);
        foreach (var observer in Factory.Services.GetServices<IPresentationObserver>())
        {
            await observer.OnChangedAsync(state);
        }
    }

    private static async Task<JsonElement> NextStateAsync(GuestClient guest)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            if (frame.GetProperty("type").GetString() == "audienceState")
            {
                return frame;
            }
        }
    }

    public sealed class ReaderLanguageLog : IQuestionLanguageEvents
    {
        private readonly CollectedItems<(string Deck, string Call)> _calls = new();

        public IReadOnlyList<string> For(string deckId) => [.. _calls.Items.Where(c => c.Deck == deckId).Select(c => c.Call)];

        public Task ReaderLanguageAsync(string deckId, string language, CancellationToken cancellationToken)
        {
            _calls.Add((deckId, $"reader {deckId} {language}"));
            return Task.CompletedTask;
        }

        public Task SpeakerLanguageChangedAsync(string deckId, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    // Records the language each composition asks the activity for; an activity on screen is never needed here.
    public sealed class RecordingActivity : IAudienceActivity
    {
        private readonly Lock _gate = new();
        private readonly List<(string Deck, string? Language)> _asked = [];

        public void Clear(string deckId)
        {
            lock (_gate)
            {
                _asked.RemoveAll(a => a.Deck == deckId);
            }
        }

        public IReadOnlyList<string?> Languages(string deckId)
        {
            lock (_gate)
            {
                return [.. _asked.Where(a => a.Deck == deckId).Select(a => a.Language)];
            }
        }

        public Task<PollActivity?> ForDeckAsync(string deckId, string? language)
        {
            lock (_gate)
            {
                _asked.Add((deckId, language));
            }
            return Task.FromResult<PollActivity?>(null);
        }

        public Task<PollActivity?> ForCodeAsync(string code, string? language) => Task.FromResult<PollActivity?>(null);

        public Task<PollActivity?> ForSessionAsync(string deckId, Guid sessionId, string? language) => Task.FromResult<PollActivity?>(null);
    }
}
