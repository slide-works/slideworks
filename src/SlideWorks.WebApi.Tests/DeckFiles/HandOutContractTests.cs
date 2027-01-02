using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The shapes of handing files out (SW-569 C8 to C11): the room's files on a phone's state, the records against
// src/contracts/screens/deck-files.json, and the routes. The real relay, sessions and hub; SW-4's registry is stood in by a
// settable IPresentations.
[TestFixture]
[CancelAfter(60000)]
public class HandOutContractTests : ApiTestFixture
{
    private readonly HashSet<string> _refreshFails = [];

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<SettablePresentations>().AddSingleton<IPresentations>(provider => provider.GetRequiredService<SettablePresentations>());
        services.Decorate<IAudienceRelay>((_, inner) => new FailingRefresh(inner, _refreshFails));
    };

    private SettablePresentations Presentations => Factory.Services.GetRequiredService<SettablePresentations>();

    [Test]
    public async Task State_WhenAFileIsHandedOut_ShouldCarryIt()
    {
        var (deck, code) = await GoLiveAsync();
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");
        var file = (await DeckFileSeed.AddAsync(Factory, deck, "worksheet.pdf", slides: [1], toAudience: true)).Id;
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th");
        await MoveAsync(deck, 1);
        var before = await NextStateAsync(guest);

        await DeckFileSeed.HandOutAsync(Factory, deck, file);
        await Relay(r => r.RefreshAsync(deck));
        var handedOut = await NextStateAsync(guest);
        await MoveAsync(deck, 2);
        var moved = await NextStateAsync(guest);

        joined.TryGetProperty("files", out _).ShouldBeFalse();
        before.TryGetProperty("files", out _).ShouldBeFalse();
        Ids(handedOut).ShouldBe([file]);
        handedOut.GetProperty("files")[0].GetProperty("here").GetBoolean().ShouldBeTrue();
        handedOut.GetProperty("language").GetProperty("code").GetString().ShouldBe("th");
        handedOut.GetProperty("revision").GetInt64().ShouldBe(before.GetProperty("revision").GetInt64());
        Ids(moved).ShouldBe([file]);
        moved.GetProperty("files")[0].GetProperty("here").GetBoolean().ShouldBeFalse();
        foreach (var language in new[] { "en", "th", null })
        {
            var current = await CurrentAsync(deck, language);
            current.Files.ShouldNotBeNull().Select(f => f.Id).ShouldBe([file]);
        }
        using var join = await Client.GetAsync($"/api/join/{code}");
        Ids((await join.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("state")).ShouldBe([file]);
    }

    [Test]
    public async Task State_WhenTheDeckHasPresentersOnlyFiles_ShouldNotNameThem()
    {
        var (deck, code) = await GoLiveAsync();
        var hidden = (await DeckFileSeed.AddAsync(Factory, deck, "answers-for-sam.pdf", note: "One copy for the host.")).Id;
        await DeckFileSeed.HandOutAsync(Factory, deck, hidden);
        var open = (await DeckFileSeed.AddAsync(Factory, deck, "budget.xlsx", note: "Last year's numbers.", toAudience: true)).Id;
        // Seeded rows tell no phone, and Go live has already cached a state.
        await Relay(r => r.RefreshAsync(deck));
        await using var guest = await GuestClient.ConnectAsync(Factory);

        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await MoveAsync(deck, 1);
        var pushed = await NextStateAsync(guest);

        foreach (var frame in new[] { joined, pushed })
        {
            Ids(frame).ShouldBe([open]);
            frame.GetRawText().ShouldNotContain("answers-for-sam");
            frame.GetRawText().ShouldNotContain(hidden);
            frame.GetRawText().ShouldNotContain("numbers");
            frame.GetRawText().ShouldNotContain("host");
        }
    }

    [Test]
    public async Task Write_WhenAFileIsMadePresentersOnly_ShouldLeaveThePhones()
    {
        var (deck, code) = await GoLiveAsync();
        var file = (await DeckFileSeed.AddAsync(Factory, deck, "budget.xlsx", toAudience: true)).Id;
        // Seeded rows tell no phone, and Go live has already cached a state.
        await Relay(r => r.RefreshAsync(deck));
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        Ids(joined).ShouldBe([file]);

        await KeepForPresentersAsync(deck, file);
        var pushed = await NextStateAsync(guest);

        pushed.TryGetProperty("files", out _).ShouldBeFalse();
        (await CurrentAsync(deck, null)).Files.ShouldBeNull();
    }

    // A repeat of a committed write changes nothing and sends nothing, so the event can't wait for the phones.
    [Test]
    public async Task Write_WhenThePhonesRefreshFails_ShouldStillSayTheFilesChanged()
    {
        var (deck, _) = await GoLiveAsync();
        var file = (await DeckFileSeed.AddAsync(Factory, deck, "budget.xlsx", toAudience: true)).Id;
        var changed = Channel.CreateUnbounded<DeckEvent>();
        using var subscription = Factory.Services.GetRequiredService<IDeckEvents>().Subscribe(deck, published =>
        {
            if (published is DeckFilesChanged)
            {
                changed.Writer.TryWrite(published);
            }
            return Task.CompletedTask;
        });
        _refreshFails.Add(deck);

        await Should.ThrowAsync<LiveUnavailableException>(() => KeepForPresentersAsync(deck, file));

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        (await changed.Reader.ReadAsync(timeout.Token)).DeckId.ShouldBe(deck);
        await using var scope = Factory.Services.CreateAsyncScope();
        var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckFiles.SingleAsync(f => f.Id == file);
        row.ToAudience.ShouldBeFalse();
    }

    [Test]
    public async Task AudienceState_WhenThereAreNoFiles_ShouldLeaveThemOff()
    {
        var (deck, code) = await GoLiveAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "script.txt");
        await using var guest = await GuestClient.ConnectAsync(Factory);

        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await MoveAsync(deck, 1);
        var pushed = await NextStateAsync(guest);
        var cached = await CurrentAsync(deck, null);

        joined.GetProperty("phase").GetString().ShouldBe("live");
        joined.TryGetProperty("files", out _).ShouldBeFalse();
        pushed.TryGetProperty("files", out _).ShouldBeFalse();
        cached.Files.ShouldBeNull();
        JsonSerializer.Serialize<AudienceEvent>(cached, JsonSerializerOptions.Web).ShouldNotContain("\"files\"");
    }

    [Test]
    public async Task Cache_ShouldKeepTheFilesOfAState()
    {
        var cache = new StoredAudienceCache(new InMemoryLiveStore(TimeProvider.System));
        var state = new AudienceState("deck-1", 1, AudiencePhase.Live, null, 0, null, null, null, Files: [new AudienceFile("df_1", "a.pdf", "PDF", "1 KB", true)]);

        await cache.StoreAsync("deck-1", await cache.FenceAsync("deck-1", ["en"]), new(false, "en", []), [("en", state)]);
        var read = await cache.GetAsync("deck-1", "en");

        read.ShouldNotBeNull().Files.ShouldBe(state.Files);
    }

    [Test]
    public async Task GuestView_ShouldSayHasFilesOnlyWhenTheDeckOffersOne()
    {
        var (deck, code) = await GoLiveAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "script.txt");
        var without = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{code}");
        await DeckFileSeed.AddAsync(Factory, deck, "worksheet.pdf", slides: [1], toAudience: true);

        var live = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{code}");
        await DeckFileSeed.EndSessionAsync(Factory, deck, daysAgo: 1);
        var after = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{code}");

        without.TryGetProperty("hasFiles", out _).ShouldBeFalse();
        live.GetProperty("hasFiles").GetBoolean().ShouldBeTrue();
        after.GetProperty("state").GetProperty("phase").GetString().ShouldNotBe("live");
        after.GetProperty("hasFiles").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task PresenterView_WhenTheStubGivesNoFiles_ShouldLeaveThemOff()
    {
        var (deck, _) = await GoLiveAsync();

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/presenter");

        view.GetProperty("slides").GetArrayLength().ShouldBeGreaterThan(0);
        view.TryGetProperty("files", out _).ShouldBeFalse();
    }

    [Test]
    public void Records_ShouldMatchTheirSamples()
    {
        var sample = Sample();

        SameJson(sample, "audienceFiles", Read<IReadOnlyList<AudienceFile>>(sample, "audienceFiles"));
        SameJson(sample, "presenterFiles", Read<IReadOnlyList<PresenterFile>>(sample, "presenterFiles"));
        SameJson(sample, "guestFiles", Read<GuestFilesView>(sample, "guestFiles"));
        SameJson(sample, "guestFileLink", Read<GuestFileLink>(sample, "guestFileLink"));
        foreach (var (member, refusal) in new[] { ("notLive", DeckFileRefusals.NotLive()), ("notForAudience", DeckFileRefusals.NotForAudience()) })
        {
            sample.GetProperty(member).GetProperty("error").GetString().ShouldBe(refusal.Error);
            sample.GetProperty(member).GetProperty("message").GetString().ShouldBe(refusal.Message);
        }
    }

    // The routes are stubs: this says only that each is there and answers in JSON.
    [TestCase("POST", "/api/decks/{deck}/files/df_none/hand-out")]
    [TestCase("GET", "/api/join/{code}/files")]
    [TestCase("GET", "/th/api/join/{code}/files")]
    [TestCase("GET", "/api/join/{code}/files/df_none/content")]
    [TestCase("POST", "/api/join/{code}/files/df_none/link")]
    [TestCase("GET", "/api/join/downloads/none")]
    public async Task Route_ShouldBeMounted(string method, string path)
    {
        var (deck, code) = await GoLiveAsync();
        using var request = new HttpRequestMessage(new HttpMethod(method), path.Replace("{deck}", deck).Replace("{code}", code));

        using var response = await Client.SendAsync(request);

        response.StatusCode.ShouldNotBe(HttpStatusCode.MethodNotAllowed);
        response.Content.Headers.ContentType.ShouldNotBeNull().MediaType.ShouldBe("application/json");
    }

    [Test]
    public async Task HandOut_WhenSignedOut_ShouldBeRefused()
    {
        var (deck, _) = await GoLiveAsync();
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var response = await anonymous.PostAsync($"/api/decks/{deck}/files/df_none/hand-out", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private async Task<(string Deck, string Code)> GoLiveAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "How", "items": ["Three", "Four"] }""");
        using var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return (deck, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!);
    }

    // A write through DeckFileWrites, as the audience switch makes it.
    private async Task KeepForPresentersAsync(string deck, string file)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await scope.ServiceProvider.GetRequiredService<DeckFileWrites>().RunAsync(
            deck,
            new DeckFileActor(TestUser.Sam.Name, ActorKind.Person, ActorVia.Web, null),
            null,
            async ct =>
            {
                (await db.DeckFiles.SingleAsync(f => f.Id == file, ct)).ToAudience = false;
                return "kept budget.xlsx for presenters";
            },
            CancellationToken.None);
    }

    private async Task MoveAsync(string deck, int slide)
    {
        var state = SettablePresentations.At(deck, slide, 0);
        Presentations.Set(state);
        foreach (var observer in Factory.Services.GetServices<IPresentationObserver>())
        {
            await observer.OnChangedAsync(state);
        }
    }

    private Task Relay(Func<IAudienceRelay, Task> call) => call(Factory.Services.GetRequiredService<IAudienceRelay>());

    private async Task<AudienceState> CurrentAsync(string deck, string? language)
        => (await Factory.Services.GetRequiredService<IAudienceRelay>().CurrentAsync(deck, language)).ShouldNotBeNull();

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

    private static IEnumerable<string> Ids(JsonElement state) => state.GetProperty("files").EnumerateArray().Select(f => f.GetProperty("id").GetString()!);

    private static JsonElement Sample()
        => JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "deck-files.json")));

    private static T Read<T>(JsonElement sample, string member) => sample.GetProperty(member).Deserialize<T>(JsonSerializerOptions.Web)!;

    private static void SameJson<T>(JsonElement sample, string member, T record)
    {
        var json = JsonSerializer.Serialize(record, JsonSerializerOptions.Web);
        JsonNode.DeepEquals(JsonNode.Parse(json), JsonNode.Parse(sample.GetProperty(member).GetRawText())).ShouldBeTrue($"{member}: {json}");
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
