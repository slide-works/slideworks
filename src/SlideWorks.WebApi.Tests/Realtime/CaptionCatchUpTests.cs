using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The catch-up a guest or watcher gets on joining mid-talk (C5): the captionsState event, then the last lines of its language
// group, oldest first. The history is seeded straight from the factory's services; the pipeline fills it in a later wave.
[TestFixture]
[CancelAfter(30000)]
public class CaptionCatchUpTests : ApiTestFixture
{
    private readonly List<IAsyncDisposable> _connections = [];
    private int _codes = 740000;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeAudienceSessions.AddTo(services);
        FakeAudienceRelay.AddTo(services);
    };

    private ICaptionHistory History => Factory.Services.GetRequiredService<ICaptionHistory>();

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
    public async Task JoinAudience_WhenRoomLiveWithTwoLines_ShouldSendStateThenBothOldestFirst()
    {
        var (deck, code) = await LiveDeckAsync("en");
        await SeedAsync(deck, "en", 1, 2);

        var guest = await JoinedGuestAsync(code);

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
        var first = await guest.NextAudienceAsync();
        var second = await guest.NextAudienceAsync();
        first.GetProperty("type").GetString().ShouldBe("caption");
        first.GetProperty("seq").GetInt64().ShouldBe(1);
        second.GetProperty("seq").GetInt64().ShouldBe(2);
    }

    [Test]
    public async Task JoinAudience_WhenRoomOff_ShouldSendNoLines()
    {
        var (deck, code) = await LiveDeckAsync("en");
        await Factory.Services.GetRequiredService<ICaptionsRoom>().SetAsync(deck, CaptionsRoomState.Off);
        await SeedAsync(deck, "en", 1, 2);

        var guest = await JoinedGuestAsync(code);
        await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new CaptionsState(deck, CaptionsRunState.Live, null, ["en"], "Sam"));

        var next = await guest.NextAudienceAsync();
        next.GetProperty("type").GetString().ShouldBe("captionsState");
    }

    [Test]
    public async Task JoinAudience_WhenLinesAreForAnotherGroup_ShouldSendOnlyTheGuestsGroup()
    {
        var (deck, code) = await LiveDeckAsync("en");
        await SeedAsync(deck, "th", 1);
        await SeedAsync(deck, "en", 2);

        var guest = await JoinedGuestAsync(code);

        _ = await NextOfTypeAsync(guest, "captionsState");
        (await guest.NextAudienceAsync()).GetProperty("seq").GetInt64().ShouldBe(2);
    }

    // The session behind a code is gone (the relay has no state): the join is refused and the guest is sent none of that deck's
    // captions. The same connection then joins a live deck, and the first lines it is sent are that deck's, so nothing came
    // between (no delay: the order of one connection's frames is the proof).
    [Test]
    public async Task JoinAudience_WhenTheDeckHasNoStateAndCaptionsAreOn_ShouldRefuseAndSendNoCaptionHistory()
    {
        var (gone, goneCode) = await LiveDeckAsync("en", withState: false);
        await SeedAsync(gone, "en", 99);
        var (deck, code) = await LiveDeckAsync("en");
        await SeedAsync(deck, "en", 1);
        var guest = await GuestClient.ConnectAsync(Factory);
        _connections.Add(guest);

        var refused = await Should.ThrowAsync<HubException>(() => guest.Connection.InvokeAsync<JsonElement>("JoinAudience", goneCode));
        refused.Message.ShouldContain("no_session", Case.Sensitive);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);

        (await NextOfTypeAsync(guest, "captionsState")).GetProperty("state").GetString().ShouldBe("live");
        (await guest.NextAudienceAsync()).GetProperty("seq").GetInt64().ShouldBe(1, "the refused join was sent no history");
    }

    [Test]
    public async Task SetLanguage_WhenMovingToAnotherGroup_ShouldSendThatGroupsLines()
    {
        var (deck, code) = await LiveDeckAsync("en");
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");
        await SeedAsync(deck, "en", 1);
        await SeedAsync(deck, "th", 5, 6);
        var guest = await JoinedGuestAsync(code);
        _ = await NextOfTypeAsync(guest, "captionsState");
        _ = await NextOfTypeAsync(guest, "caption");

        await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");

        var first = await NextOfTypeAsync(guest, "caption");
        var second = await guest.NextAudienceAsync();
        first.GetProperty("seq").GetInt64().ShouldBe(5);
        second.GetProperty("seq").GetInt64().ShouldBe(6);
    }

    [Test]
    public async Task WatchAudience_WhenRoomLiveWithLines_ShouldSendStateAndNoLines()
    {
        var (deck, _) = await LiveDeckAsync("en");
        await SeedAsync(deck, "en", 1, 2);
        var owner = await HubReceiver.StartAsync(Factory, TestUser.Sam);
        _connections.Add(owner);

        await owner.Connection.InvokeAsync("WatchAudience", deck);
        await owner.Connection.InvokeAsync("WatchAudience", deck);

        var first = await owner.NextAudienceAsync();
        var second = await owner.NextAudienceAsync();
        first.GetProperty("type").GetString().ShouldBe("captionsState");
        second.GetProperty("type").GetString().ShouldBe("captionsState");
    }

    private async Task SeedAsync(string deck, string language, params long[] seqs)
    {
        var run = (await Factory.Services.GetRequiredService<ICaptionsRoom>().CurrentAsync(deck)).RunId;
        foreach (var seq in seqs)
        {
            await History.AddAsync(new CaptionLine(deck, seq, CaptionKind.Final, language, "en", $"line {seq}", true, 1) { Group = AudienceSlideGroups.Name(deck, language) }, run);
        }
    }

    // A deck Sam owns, live under a fresh code, with the captions room live in a run.
    private async Task<(string Deck, string Code)> LiveDeckAsync(string primary, bool withState = true)
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Caption talk");
        var code = Interlocked.Increment(ref _codes).ToString(System.Globalization.CultureInfo.InvariantCulture);
        Factory.Services.GetRequiredService<FakeAudienceSessions>().Set(code, deck, $"s{code}", AudiencePhase.Live);
        if (withState)
        {
            Factory.Services.GetRequiredService<FakeAudienceRelay>().Set(new AudienceState(deck, 1, AudiencePhase.Live, null, 0, null, null, null) { Group = AudienceSlideGroups.Name(deck, primary) });
        }
        await Factory.Services.GetRequiredService<ICaptionsRoom>().SetAsync(deck, new CaptionsRoomState(CaptionsRunState.Live, null, ["en"], false, Guid.NewGuid(), "connection-1", Guid.NewGuid(), "Sam", 0));
        return (deck, code);
    }

    private async Task<GuestClient> JoinedGuestAsync(string code)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        _connections.Add(guest);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        return guest;
    }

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
