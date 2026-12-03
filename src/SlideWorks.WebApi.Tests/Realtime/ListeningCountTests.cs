using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// SetListening (C1) and the headphone counts (C2): the guest's call marks its connection's roster seat, and the roster counts
// distinct guests listening per placed language. The real hub and roster; the counts are read from the roster itself, and the
// marks the hub makes on Reading in are recorded, so a refusal can be shown to publish nothing. Sam owns every deck, which
// offers th then ja after the primary en.
[TestFixture]
[CancelAfter(60000)]
public class ListeningCountTests : ApiTestFixture
{
    private readonly List<IAsyncDisposable> _connections = [];

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<RecordingReadingIn>().AddSingleton<IReadingIn>(provider => provider.GetRequiredService<RecordingReadingIn>());
        services.AddSingleton<SwitchableLimiter>().AddSingleton<IJoinLookupLimiter>(provider => provider.GetRequiredService<SwitchableLimiter>());
    };

    private RecordingReadingIn Marks => Factory.Services.GetRequiredService<RecordingReadingIn>();

    [TearDown]
    public async Task DisconnectAsync()
    {
        Factory.Services.GetRequiredService<SwitchableLimiter>().Open = true;
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task SetListening_WhenGuestListensInThai_ShouldCountOneListener()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");
        await JoinAsync(code, "th");

        await guest.Connection.InvokeAsync("SetListening", code, true);

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 2, 1)]);
        Marks.Decks.ShouldContain(deck);
    }

    [Test]
    public async Task SetListening_WhenSameGuestListensOnTwoConnections_ShouldCountOnce()
    {
        var (deck, code) = await LiveDeckAsync();
        var id = GuestCookie.NewId();
        var first = await JoinAsync(code, "th", id);
        var second = await JoinAsync(code, "th", id);

        await first.Connection.InvokeAsync("SetListening", code, true);
        await second.Connection.InvokeAsync("SetListening", code, true);

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 1)]);
    }

    [Test]
    public async Task SetListening_WhenGuestStopsListening_ShouldDropTheListener()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");
        await guest.Connection.InvokeAsync("SetListening", code, true);

        await guest.Connection.InvokeAsync("SetListening", code, false);

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 0)]);
    }

    [Test]
    public async Task SetListening_WhenConnectionCloses_ShouldDropTheListener()
    {
        var (deck, code) = await LiveDeckAsync();
        await JoinAsync(code, "th");
        var leaving = await JoinAsync(code, "th");
        await leaving.Connection.InvokeAsync("SetListening", code, true);
        var marked = Marks.Decks.Count;

        await leaving.DisposeAsync();
        await Marks.WhenAsync(decks => decks.Count > marked);

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 0)]);
    }

    [Test]
    public async Task SetListening_WhenJoinedADifferentDeck_ShouldRefuseNotJoined()
    {
        var (_, joinedCode) = await LiveDeckAsync();
        var (_, otherCode) = await LiveDeckAsync();
        var guest = await JoinAsync(joinedCode, "th");

        var refused = await Should.ThrowAsync<HubException>(() => guest.Connection.InvokeAsync("SetListening", otherCode, true));

        refused.Message.ShouldContain(DeckHub.NOT_JOINED, Case.Sensitive);
    }

    [Test]
    public async Task SetListening_WhenGuestSwitchesLanguage_ShouldMoveTheListener()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");
        await guest.Connection.InvokeAsync("SetListening", code, true);

        await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "ja");

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("ja", 1, 1)]);
    }

    [Test]
    public async Task SetListening_WhenGuestJoinsAgain_ShouldClearListening()
    {
        var (deck, code) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");
        await guest.Connection.InvokeAsync("SetListening", code, true);

        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("en", 1, 0)]);
    }

    [Test]
    public async Task SetListening_WhenNoGuestId_ShouldRefuseNoGuest()
    {
        var (_, code) = await LiveDeckAsync();
        var anonymous = await GuestClient.ConnectAsync(Factory, noCookie: true);
        _connections.Add(anonymous);

        var refused = await Should.ThrowAsync<HubException>(() => anonymous.Connection.InvokeAsync("SetListening", code, true));

        refused.Message.ShouldContain(DeckHub.NO_GUEST, Case.Sensitive);
    }

    [Test]
    public async Task SetListening_WhenTooManyAttempts_ShouldRefuseTooManyAttempts()
    {
        var (_, code) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");
        Factory.Services.GetRequiredService<SwitchableLimiter>().Open = false;

        var refused = await Should.ThrowAsync<HubException>(() => guest.Connection.InvokeAsync("SetListening", code, true));

        refused.Message.ShouldContain(DeckHub.TOO_MANY_ATTEMPTS, Case.Sensitive);
    }

    [Test]
    public async Task SetListening_WhenNoSession_ShouldRefuseNoSession()
    {
        var (_, code) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");

        var refused = await Should.ThrowAsync<HubException>(() => guest.Connection.InvokeAsync("SetListening", "999999", true));

        refused.Message.ShouldContain(DeckHub.NO_SESSION, Case.Sensitive);
    }

    [Test]
    public async Task SetListening_WhenRefused_ShouldStoreNothingAndPublishNothing()
    {
        var (deck, code) = await LiveDeckAsync();
        var (_, otherCode) = await LiveDeckAsync();
        var guest = await JoinAsync(code, "th");
        var marked = Marks.Decks.Count;

        await Should.ThrowAsync<HubException>(() => guest.Connection.InvokeAsync("SetListening", otherCode, true));
        await Should.ThrowAsync<HubException>(() => guest.Connection.InvokeAsync("SetListening", "999999", true));

        (await ReadingAsync(deck)).ShouldBe([new ReadingInCount("th", 1, 0)]);
        Marks.Decks.Count.ShouldBe(marked);
    }

    private async Task<IReadOnlyList<ReadingInCount>> ReadingAsync(string deck)
        => await Factory.Services.GetRequiredService<IAudienceRoster>().ReadingAsync(deck);

    private async Task<(string Deck, string Code)> LiveDeckAsync()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th", "ja");
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return (deck, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!);
    }

    // The guest joins and, when a language is given, picks it; both calls have returned, so the hub has placed the connection.
    private async Task<GuestClient> JoinAsync(string code, string? language = null, string? guestId = null)
    {
        var guest = await GuestClient.ConnectAsync(Factory, guestId: guestId);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        if (language != null)
        {
            await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, language);
        }
        return guest;
    }

    // Stands in for the pump: records the decks the hub marked, in order, and publishes nothing.
    private sealed class RecordingReadingIn : IReadingIn
    {
        private readonly CollectedItems<string> _marks = new();

        public IReadOnlyList<string> Decks => _marks.Items;

        public Task WhenAsync(Func<IReadOnlyList<string>, bool> condition) => _marks.WhenAsync(condition);

        public void Changed(string deckId) => _marks.Add(deckId);

        public Task<IReadOnlyList<ReadingInCount>?> CurrentAsync(string deckId) => Task.FromResult<IReadOnlyList<ReadingInCount>?>(null);
    }

    private sealed class SwitchableLimiter : IJoinLookupLimiter
    {
        public bool Open { get; set; } = true;

        public bool Allow(string callerKey) => Open;

        public void Miss(string callerKey)
        {
        }

        public void Hit(string callerKey)
        {
        }

        public bool OverMissLimit(string callerKey) => !Open;

        public void RecordMiss(string callerKey)
        {
        }
    }
}
