using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The wheel on screen as guests get it (SW-623 C5): the real relay and hub over a deck with two wheel slides and a quote,
// and SW-4's registry stood in by SettablePresentations, so a test sets the wheel it needs and tells the observers.
// Translations are seeded with TranslationRowSeed. Sam owns every deck.
[TestFixture]
[CancelAfter(60000)]
public class AudienceWheelTests : PollTestFixture
{
    private const string NOOR = "Noor";
    private const string NOOR_TH = "นูร์";
    private const string NOOR_JA = "ヌール";
    private const string OTHER_NOOR_TH = "หนูร์";
    private const string PLOY = "Ploy";
    private const string PLOY_TH = "พลอย";

    private static readonly string[] _entries = ["Ben", NOOR, PLOY, "Mateo"];

    // Noor was just picked and Ploy before that.
    private static readonly WheelState _spun = new(4, [new WheelMark(2, PLOY, true)], new WheelPick(1, NOOR), false, [PLOY], -0.2);

    private TranslationRowSeed Seed => new(Factory.Services);

    [Test]
    public async Task State_WhenTheWheelSpins_ShouldReachEveryLanguageWithTheSamePick()
    {
        var deck = await TranslatedDeckAsync();
        await using var english = await JoinedAsync(deck);
        await using var thai = await JoinedAsync(deck, "th");
        await using var japanese = await JoinedAsync(deck, "ja");
        var wheel = Spinning(deck);

        await TellAsync(deck, 1, wheel);

        foreach (var (guest, name) in new[] { (english, NOOR), (thai, NOOR_TH), (japanese, NOOR_JA) })
        {
            var frame = await NextStateAsync(guest);
            var sent = frame.GetProperty("wheel");
            Names(sent).ShouldBe(Names(Sample("guest")), ignoreOrder: true);
            sent.GetProperty("total").GetInt32().ShouldBe(4);
            sent.GetProperty("on").GetInt32().ShouldBe(3);
            sent.GetProperty("off").EnumerateArray().Select(i => i.GetInt32()).ShouldBe([2]);
            sent.GetProperty("last").GetProperty("index").GetInt32().ShouldBe(1);
            sent.GetProperty("last").GetProperty("name").GetString().ShouldBe(name);
            var spin = sent.GetProperty("spin");
            spin.GetProperty("id").GetInt64().ShouldBe(wheel.Spin!.Id);
            spin.GetProperty("land").GetDouble().ShouldBe(-0.2);
            spin.GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(wheel.Spin.Clock.ClosesAt);
            spin.GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now);
            frame.GetRawText().ShouldNotContain(deck.Id, Case.Sensitive);
        }
    }

    [Test]
    public async Task State_WhenTheEntryIsTranslated_ShouldNameItInTheGuestsLanguage()
    {
        var deck = await TranslatedDeckAsync();
        await using var thai = await JoinedAsync(deck, "th");

        await TellAsync(deck, 1, Spinning(deck));

        var wheel = (await NextStateAsync(thai)).GetProperty("wheel");
        wheel.GetProperty("last").GetProperty("name").GetString().ShouldBe(NOOR_TH);
        // Before keeps no index, so it goes as stored.
        wheel.GetProperty("before").EnumerateArray().Select(n => n.GetString()).ShouldBe([PLOY]);
    }

    [Test]
    public async Task State_WhenTheEntryWasEditedSinceTheSpin_ShouldNameItByItsStoredName()
    {
        var deck = await TranslatedDeckAsync();
        await StoreAsync(deck.Id, 1, "wheel", SlotsOf(["Ben", "Nora", PLOY, "Mateo"]));
        await Seed.LinesAsync(deck.Id, 1, Lines("th", ("/headline", "ใครต่อไป", "Who goes next?"), ("/entries/1", "นอรา", "Nora")));
        await using var thai = await JoinedAsync(deck, "th");

        await TellAsync(deck, 1, Spinning(deck));

        var state = await NextStateAsync(thai);
        state.GetProperty("current").GetProperty("slots").GetProperty("entries")[1].GetString().ShouldBe("นอรา");
        state.GetProperty("wheel").GetProperty("last").GetProperty("name").GetString().ShouldBe(NOOR);
    }

    [Test]
    public async Task State_WhenTwoEntriesShareAName_ShouldNameThePickedOnesTranslation()
    {
        var deck = await TranslatedDeckAsync();
        await StoreAsync(deck.Id, 1, "wheel", SlotsOf(["Ben", NOOR, NOOR, "Mateo"]));
        await Seed.LinesAsync(deck.Id, 1, Lines(
            "th", ("/headline", "ใครต่อไป", "Who goes next?"), ("/entries/1", NOOR_TH, NOOR), ("/entries/2", OTHER_NOOR_TH, NOOR)));
        await using var thai = await JoinedAsync(deck, "th");

        await TellAsync(deck, 1, SecondPicked(deck));

        var wheel = (await NextStateAsync(thai)).GetProperty("wheel");
        wheel.GetProperty("last").GetProperty("index").GetInt32().ShouldBe(2);
        wheel.GetProperty("last").GetProperty("name").GetString().ShouldBe(OTHER_NOOR_TH);
    }

    // Picked at index 2, which the slide has since given to Ploy.
    [Test]
    public async Task State_WhenThePickedNameHasMovedSinceTheSpin_ShouldNameItByItsStoredName()
    {
        var deck = await TranslatedDeckAsync();
        await StoreAsync(deck.Id, 1, "wheel", SlotsOf(["Ben", NOOR, PLOY, "Mateo"]));
        await Seed.LinesAsync(deck.Id, 1, Lines(
            "th", ("/headline", "ใครต่อไป", "Who goes next?"), ("/entries/1", NOOR_TH, NOOR), ("/entries/2", PLOY_TH, PLOY)));
        await using var thai = await JoinedAsync(deck, "th");

        await TellAsync(deck, 1, SecondPicked(deck));

        var state = await NextStateAsync(thai);
        state.GetProperty("current").GetProperty("slots").GetProperty("entries")[1].GetString().ShouldBe(NOOR_TH);
        state.GetProperty("wheel").GetProperty("last").GetProperty("name").GetString().ShouldBe(NOOR);
    }

    [Test]
    public async Task State_WhenTranslationsAreOff_ShouldNameTheStoredEntry()
    {
        var deck = await TranslatedDeckAsync();
        await Seed.SettingsAsync(deck.Id, false, "en", "th", "ja");
        await using var thai = await JoinedAsync(deck, "th");

        await TellAsync(deck, 1, Spinning(deck));

        (await NextStateAsync(thai)).GetProperty("wheel").GetProperty("last").GetProperty("name").GetString().ShouldBe(NOOR);
    }

    [Test]
    public async Task State_WhenAGuestJoinsPartWayThroughTheSpin_ShouldHaveTheTimeLeft()
    {
        var deck = await TranslatedDeckAsync();
        var wheel = Spinning(deck);
        await TellAsync(deck, 1, wheel);
        Clock.Advance(TimeSpan.FromSeconds(2));

        var spin = (await JoinStateAsync(deck)).GetProperty("wheel").GetProperty("spin");

        spin.GetProperty("id").GetInt64().ShouldBe(wheel.Spin!.Id);
        var clock = spin.GetProperty("clock");
        (clock.GetProperty("closesAt").GetInt64() - clock.GetProperty("now").GetInt64()).ShouldBe(3000);
    }

    [Test]
    public async Task State_WhenAGuestJoinsAfterTheSpin_ShouldHaveNoSpin()
    {
        var deck = await TranslatedDeckAsync();
        await TellAsync(deck, 1, Spinning(deck));
        (await JoinStateAsync(deck)).GetProperty("wheel").TryGetProperty("spin", out _).ShouldBeTrue();
        Clock.Advance(TimeSpan.FromMilliseconds(WheelRules.SPIN_MS));

        var wheel = (await JoinStateAsync(deck)).GetProperty("wheel");

        wheel.GetProperty("last").GetProperty("name").GetString().ShouldBe(NOOR);
        wheel.TryGetProperty("spin", out _).ShouldBeFalse();
    }

    [Test]
    public async Task State_WhenAGuestSwitchesLanguageMidSpin_ShouldGetTheSameSpin()
    {
        var deck = await TranslatedDeckAsync();
        var wheel = Spinning(deck);
        await TellAsync(deck, 1, wheel);
        await using var guest = await JoinedAsync(deck);
        Clock.Advance(TimeSpan.FromSeconds(1));

        var state = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, "th");

        var sent = state.GetProperty("wheel");
        sent.GetProperty("last").GetProperty("name").GetString().ShouldBe(NOOR_TH);
        sent.GetProperty("spin").GetProperty("id").GetInt64().ShouldBe(wheel.Spin!.Id);
        sent.GetProperty("spin").GetProperty("clock").GetProperty("closesAt").GetInt64().ShouldBe(wheel.Spin.Clock.ClosesAt);
    }

    // Slide 2 is a quote, slide 3 another wheel, and then slide 1 is no longer a wheel at all.
    [Test]
    public async Task State_WhenTheSlideIsNotAWheel_ShouldLeaveTheWheelOff()
    {
        var deck = await TranslatedDeckAsync();
        await using var guest = await JoinedAsync(deck);
        var wheel = Spinning(deck);
        await TellAsync(deck, 1, wheel);
        (await NextStateAsync(guest)).TryGetProperty("wheel", out _).ShouldBeTrue();

        foreach (var slide in new[] { 2, 3 })
        {
            await TellAsync(deck, slide, wheel);

            var state = await NextStateAsync(guest);
            state.GetProperty("current").GetProperty("index").GetInt32().ShouldBe(slide);
            state.TryGetProperty("wheel", out _).ShouldBeFalse();
        }

        await StoreAsync(deck.Id, 1, "quote", _quote);
        await TellAsync(deck, 1, wheel);

        (await NextStateAsync(guest)).TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    [Test]
    public async Task State_WhenTheDeckIsNotLive_ShouldHaveNoWheel()
    {
        var deck = await TranslatedDeckAsync();
        var relay = Factory.Services.GetRequiredService<IAudienceRelay>();
        await TellAsync(deck, 1, Spinning(deck));
        (await relay.CurrentAsync(deck.Id, null))!.Wheel.ShouldNotBeNull();
        (await Client.DeleteAsync($"/api/decks/{deck.Id}/live")).EnsureSuccessStatusCode();

        var ended = await relay.CurrentAsync(deck.Id, null);
        // An ended deck is a lobby again two hours on.
        Clock.Advance(TimeSpan.FromHours(3));
        var lobby = await relay.CurrentAsync(deck.Id, null);

        ended.ShouldNotBeNull().Phase.ShouldBe(AudiencePhase.Ended);
        ended.Wheel.ShouldBeNull();
        lobby.ShouldNotBeNull().Phase.ShouldBe(AudiencePhase.Lobby);
        lobby.Wheel.ShouldBeNull();
    }

    private static readonly string _quote = JsonSerializer.Serialize(new { quote = "Ship it", attribution = "Sam Rivera" });

    private long Now => Clock.GetUtcNow().ToUnixTimeMilliseconds();

    private static string SlotsOf(string[] entries) => JsonSerializer.Serialize(new { headline = "Who goes next?", entries });

    // Slide 1's wheel, spun this moment.
    private PresentationWheel Spinning(WheelDeck deck)
        => PresentationWheel.From(deck.Key, _spun, Now, TimeSpan.Zero, Clock.GetUtcNow());

    // Slide 1's wheel with the Noor at index 2 just picked.
    private PresentationWheel SecondPicked(WheelDeck deck)
        => PresentationWheel.From(
            deck.Key, _spun with { Off = [], Last = new WheelPick(2, NOOR), Before = [] }, Now, TimeSpan.Zero, Clock.GetUtcNow());

    // Slides 1 and 3 are wheels with the same entries, slide 2 a quote. Translations are on, with slide 1 in th and ja.
    private async Task<WheelDeck> TranslatedDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent, "Wheel talk");
        await DeckSeed.AddSlideAsync(agent, deck, "wheel", SlotsOf(_entries));
        await DeckSeed.AddSlideAsync(agent, deck, "quote", _quote);
        await DeckSeed.AddSlideAsync(agent, deck, "wheel", SlotsOf(_entries));
        await Seed.SettingsAsync(deck, true, "en", "th", "ja");
        await Seed.LinesAsync(deck, 1, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = new Dictionary<string, (string Text, string From)> { ["/entries/1"] = (NOOR_TH, NOOR), ["/entries/2"] = (PLOY_TH, PLOY) },
            ["ja"] = new Dictionary<string, (string Text, string From)> { ["/entries/1"] = (NOOR_JA, NOOR) },
        });
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        var code = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
        await using var scope = Factory.Services.CreateAsyncScope();
        var slideId = scope.ServiceProvider.GetRequiredService<AppDbContext>().Slides.Single(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 0).Id;
        return new WheelDeck(deck, code, slideId.ToString("N"));
    }

    private static Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>> Lines(string language, params (string Path, string Text, string From)[] lines)
        => new() { [language] = lines.ToDictionary(line => line.Path, line => (line.Text, line.From)) };

    private async Task StoreAsync(string deck, int slide, string layout, string slotsJson)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = db.Slides.Single(s => s.DeckId == deck && s.DeletedAt == null && s.Position == slide - 1);
        row.Layout = layout;
        row.SlotsJson = slotsJson;
        await db.SaveChangesAsync();
    }

    private async Task<GuestClient> JoinedAsync(WheelDeck deck, string? language = null)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
        if (language is not null)
        {
            await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", deck.Code, language);
        }
        return guest;
    }

    // The state a guest who joins now is answered with.
    private async Task<JsonElement> JoinStateAsync(WheelDeck deck)
    {
        await using var guest = await GuestClient.ConnectAsync(Factory);
        return await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", deck.Code);
    }

    // What SW-4's registry does on an accepted change: record the state, then tell every observer.
    private async Task TellAsync(WheelDeck deck, int slide, PresentationWheel wheel)
    {
        var state = SettablePresentations.At(deck.Id, slide) with { Wheel = wheel };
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

    private static IEnumerable<string> Names(JsonElement value) => value.EnumerateObject().Select(p => p.Name);

    private static JsonElement Sample(string name)
    {
        using var contract = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "wheel.json")));
        return contract.RootElement.GetProperty(name).Clone();
    }

    private sealed record WheelDeck(string Id, string Code, string Key);
}
