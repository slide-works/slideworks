using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The caption calls of /hubs/deck (SW-884 L1, L2, D41) from a phone that joined a deck's presentation, against fake sessions and
// relay so each test is green on its own. These assert only what every caption pipeline does: a guest reading the heard
// language receives the line. Sam owns every deck.
[TestFixture]
[CancelAfter(30000)]
public class CaptionHubContractTests : ApiTestFixture
{
    private readonly List<IAsyncDisposable> _connections = [];
    private int _codes = 300000;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeAudienceSessions.AddTo(services);
        FakeAudienceRelay.AddTo(services);
    };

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
    public async Task SendCaption_WhenPhoneJoinedAndLive_ShouldReachGuestReadingThatLanguage()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Slice the user action first."));

        var line = await NextOfTypeAsync(guest, "caption");
        line.GetProperty("text").GetString().ShouldBe("Slice the user action first.");
        line.GetProperty("lang").GetString().ShouldBe("en");
        line.GetProperty("seq").GetInt64().ShouldBe(1);
    }

    // Through the real hub and pipeline: the hub moves the room's LastFinalSeq to a final's seq before the pipeline sees it,
    // and the pipeline must not take that for a late line.
    [Test]
    public async Task SendCaption_WhenFinalsSentThroughHub_ShouldReachGuestGroupInOrder()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(7, "final", "First final."));
        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(8, "final", "Second final."));

        var first = await NextOfTypeAsync(guest, "caption");
        var second = await NextOfTypeAsync(guest, "caption");
        first.GetProperty("seq").GetInt64().ShouldBe(7);
        first.GetProperty("kind").GetString().ShouldBe("final");
        second.GetProperty("seq").GetInt64().ShouldBe(8);
    }

    [Test]
    public async Task SendCaption_WhenCallerNotPresenting_ShouldRefuseNotPresenting()
    {
        var (deck, _) = await LiveDeckAsync();
        var stranger = await PhoneConnectedAsync();

        var refused = await Should.ThrowAsync<HubException>(() => stranger.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Hello")));

        refused.Message.ShouldContain("Not presenting", Case.Sensitive);
    }

    [Test]
    public async Task SendCaption_WhenRoomNotLive_ShouldRefuseCaptionsNotLive()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", "Hello")));

        refused.Message.ShouldContain("captions_not_live", Case.Sensitive);
    }

    [TestCase("   ", "en", 1)]
    [TestCase("Hello", "xx-unknown", 1)]
    [TestCase("Hello", "en", 0)]
    public async Task SendCaption_WhenSegmentInvalid_ShouldRefuseBadCaption(string text, string lang, long seq)
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync("SendCaption", deck, Segment(seq, "final", text, lang)));

        refused.Message.ShouldContain("bad_caption", Case.Sensitive);
    }

    [Test]
    public async Task SendCaption_WhenTextOverFiveHundredCharacters_ShouldRefuseBadCaption()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", new string('a', 501))));

        refused.Message.ShouldContain("bad_caption", Case.Sensitive);
    }

    [Test]
    public async Task SendCaption_WhenFiveHundredCharactersPaddedWithWhitespace_ShouldRefuseBadCaption()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", new string('a', 500) + "  ")));

        refused.Message.ShouldContain("bad_caption", Case.Sensitive);
    }

    [Test]
    public async Task SendCaption_WhenExactlyFiveHundredCharacters_ShouldReachGuest()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));

        await phone.Connection.InvokeAsync("SendCaption", deck, Segment(1, "final", new string('a', 500)));

        var line = await NextOfTypeAsync(guest, "caption");
        line.GetProperty("text").GetString()!.Length.ShouldBe(500);
    }

    [Test]
    public async Task SetCaptions_WhenPaused_ShouldSendCaptionsStateToEveryGuest()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await GuestAsync(code);
        var phone = await PhoneAsync(deck);
        await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("live"));
        _ = await NextOfTypeAsync(guest, "captionsState");

        var returned = await phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("paused", "speaker"));

        var seen = await NextOfTypeAsync(guest, "captionsState");
        seen.GetProperty("state").GetString().ShouldBe("paused");
        seen.GetProperty("pausedBy").GetString().ShouldBe("speaker");
        returned.GetProperty("state").GetString().ShouldBe("paused");
        returned.GetProperty("listening").EnumerateArray().Select(l => l.GetString()).ShouldBe(["en"]);
    }

    [Test]
    public async Task SetCaptions_WhenReconnectingSent_ShouldRefuseBadCaption()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update("reconnecting")));

        refused.Message.ShouldContain("bad_caption", Case.Sensitive);
    }

    [TestCase("paused", null)]
    [TestCase("live", "speaker")]
    [TestCase("paused", "handedOver")]
    public async Task SetCaptions_WhenPausedByDoesNotFitTheState_ShouldRefuseBadCaption(string state, string? pausedBy)
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);

        var refused = await Should.ThrowAsync<HubException>(() => phone.Connection.InvokeAsync<JsonElement>("SetCaptions", deck, Update(state, pausedBy)));

        refused.Message.ShouldContain("bad_caption", Case.Sensitive);
    }

    [Test]
    public async Task TakeControl_WhenCallerJoinedAsPhone_ShouldReturnTheCurrentControlAndRoom()
    {
        var (deck, _) = await LiveDeckAsync();
        var phone = await PhoneAsync(deck);

        var taken = await phone.Connection.InvokeAsync<JsonElement>("TakeControl", deck);

        taken.GetProperty("control").GetProperty("deckId").GetString().ShouldBe(deck);
        taken.GetProperty("captions").GetProperty("state").GetString().ShouldBe("off");
    }

    [Test]
    public async Task TakeControl_WhenCallerNotAPhone_ShouldRefuseNotPresenting()
    {
        var (deck, _) = await LiveDeckAsync();
        var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(presenter);
        await presenter.JoinAsync(deck, "k-window", role: "presenter");

        var refused = await Should.ThrowAsync<HubException>(() => presenter.Connection.InvokeAsync<JsonElement>("TakeControl", deck));

        refused.Message.ShouldContain("Not presenting", Case.Sensitive);
    }

    // hub-captions.json lists what the hub offers: its methods, its events and its refusal strings.
    [Test]
    public void HubNames_WhenComparedToContract_ShouldMatch()
    {
        var contract = JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "..", "hub-captions.json")));

        var methods = typeof(DeckHub).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Select(m => m.Name).ToHashSet();
        var discriminators = typeof(AudienceEvent).GetCustomAttributes<JsonDerivedTypeAttribute>().Select(a => a.TypeDiscriminator?.ToString()).ToHashSet();
        var refusals = contract.GetProperty("refusals").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString());

        contract.GetProperty("methods").EnumerateArray().Select(m => m.GetString()!).ShouldBeSubsetOf(methods);
        contract.GetProperty("events").EnumerateArray().Select(e => e.GetString()).Where(e => e != "presentationControl").ShouldBeSubsetOf(discriminators);
        contract.GetProperty("events").EnumerateArray().Select(e => e.GetString()).ShouldContain(DeckHub.PRESENTATION_CONTROL_METHOD);
        refusals["notPresenting"].ShouldBe(DeckHub.NOT_PRESENTING);
        refusals["captionsNotLive"].ShouldBe(DeckHub.CAPTIONS_NOT_LIVE);
        refusals["badCaption"].ShouldBe(DeckHub.BAD_CAPTION);
        refusals["notInControl"].ShouldBe(DeckHub.NOT_IN_CONTROL);
        refusals.Count.ShouldBe(4);
    }

    private static object Segment(long seq, string kind, string text, string lang = "en")
        => new { seq, kind, lang, slide = 1, heardAtMs = 1764412347912L, sttMs = 240, text, sttModel = "parakeet-tdt-0.6b-v3-int8", confidence = 0.9 };

    private static object Update(string state, string? pausedBy = null)
        => new { state, listening = new[] { "en" }, keepTranscript = true, pausedBy };

    private async Task<(string Deck, string Code)> LiveDeckAsync()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Live deck");
        var code = Interlocked.Increment(ref _codes).ToString();
        Factory.Services.GetRequiredService<FakeAudienceSessions>().Set(code, deck, "live-session", AudiencePhase.Live);
        Factory.Services.GetRequiredService<FakeAudienceRelay>().Set(State(deck));
        return (deck, code);
    }

    // Routed to the primary's slide-state group, where JoinAudience puts a guest (these decks have no settings, so en).
    private static AudienceState State(string deck)
        => new AudienceState(deck, 1, AudiencePhase.Live, new AudienceSlide(1, 2, "title", JsonDocument.Parse("""{"title":"Hi"}""").RootElement.Clone(), 0, 0, false), 0, null, null, null)
        {
            Group = AudienceSlideGroups.Name(deck, "en"),
        };

    private async Task<GuestClient> GuestAsync(string code)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        return guest;
    }

    private async Task<PresentationStates> PhoneConnectedAsync()
    {
        var phone = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(phone);
        return phone;
    }

    private async Task<PresentationStates> PhoneAsync(string deck)
    {
        var phone = await PhoneConnectedAsync();
        await phone.JoinAsync(deck, "k-phone", role: "phone");
        return phone;
    }

    // The next audience event of a type; the state pushes and counts before it are skipped.
    private static async Task<JsonElement> NextOfTypeAsync(GuestClient guest, string type)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            if (frame.GetProperty("type").GetString() == type)
            {
                return frame;
            }
        }
    }
}
