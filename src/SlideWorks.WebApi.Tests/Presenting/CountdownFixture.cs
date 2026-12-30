using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Presenting;

// The countdown tests' host and helpers (SW-614 C4): PresentingSeed's three slides with timers written to the slides'
// rows (no tool sets one), driven over the hub. The host's TimeProvider is a WallStepClock over Clock, the store can be
// made to refuse, and every state the observers were told is recorded.
public abstract class CountdownFixture : ApiTestFixture
{
    protected const long MINUTE = 60_000;

    // Five minutes, started by the slide showing.
    protected const string LAB = """{"seconds":300,"label":"Lab 1","start":"onArrival","chime":false}""";

    // Four minutes, waiting for Start.
    protected const string BREAK = """{"seconds":240,"label":"Break","start":"manual","chime":true}""";

    private readonly List<PresentationStates> _connections = [];
    private readonly RecordingObserver _observer = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .Decorate<ILiveStore>((_, inner) => new FaultyLiveStore(inner))
        .AddSingleton<IPresentationObserver>(_observer)
        .AddSingleton<TimeProvider>(new WallStepClock(Clock));

    protected FaultyLiveStore Store => (FaultyLiveStore)Factory.Services.GetRequiredService<ILiveStore>();

    protected WallStepClock Wall => (WallStepClock)Factory.Services.GetRequiredService<TimeProvider>();

    protected IPresentations Registry => Factory.Services.GetRequiredService<IPresentations>();

    // The states the observers were told since the last read.
    protected IReadOnlyList<PresentationState> Told(string deck) => _observer.Received(deck);

    [TearDown]
    public async Task DisconnectAsync()
    {
        Store.RefuseStateWrites(false);
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    // A deck with these timers on its slides 1 to 3, null for none. Keys holds each slide's key, by slide number - 1.
    protected async Task<(string Deck, string[] Keys)> DeckAsync(string? first = null, string? second = null, string? third = null)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        var keys = new[]
        {
            await StoreTimerAsync(deck, 1, first),
            await StoreTimerAsync(deck, 2, second),
            await StoreTimerAsync(deck, 3, third),
        };
        return (deck, keys);
    }

    // Writes the slide's timer (null for none), and its layout and slots when given, and returns the slide's key.
    protected async Task<string> StoreTimerAsync(string deck, int slide, string? timerJson, string? layout = null, string? slotsJson = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == slide - 1);
        row.TimerJson = timerJson;
        row.Layout = layout ?? row.Layout;
        row.SlotsJson = slotsJson ?? row.SlotsJson;
        await db.SaveChangesAsync();
        return row.Id.ToString("N");
    }

    protected async Task<PresentationStates> ConnectAsync()
    {
        var connection = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(connection);
        return connection;
    }

    // A presenter window that joined the deck's presentation, which creates it (on slide 1) when the deck has none.
    protected async Task<PresentationStates> PresentAsync(string deck)
    {
        var presenter = await ConnectAsync();
        await presenter.JoinAsync(deck, "k-presenter");
        return presenter;
    }

    protected async Task<JsonElement> StateAsync(string deck)
        => JsonSerializer.SerializeToElement(await Registry.GetAsync(deck), JsonSerializerOptions.Web);

    protected async Task GoLiveAsync(string deck)
    {
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.IsSuccessStatusCode.ShouldBeTrue();
    }

    protected static JsonElement? Countdown(JsonElement state) => state.TryGetProperty("countdown", out var countdown) ? countdown : null;

    // The countdown's slide, state and time left, or null when there is none.
    protected static (string Key, string State, long Left)? Shown(JsonElement state)
    {
        if (Countdown(state) is not { } countdown)
        {
            return null;
        }
        var left = countdown.TryGetProperty("leftMs", out var paused)
            ? paused.GetInt64()
            : countdown.GetProperty("clock").GetProperty("closesAt").GetInt64() - countdown.GetProperty("clock").GetProperty("now").GetInt64();
        return (countdown.GetProperty("key").GetString()!, countdown.GetProperty("state").GetString()!, left);
    }

    protected static long Limit(JsonElement state) => Countdown(state)!.Value.GetProperty("limitMs").GetInt64();

    protected static long Seq(JsonElement state) => state.GetProperty("seq").GetInt64();

    // What a call that is no change leaves behind: the seq where it was, the next state the window receives one above it
    // (that of the blackout sent after the call), and the observers told of that blackout only.
    protected static readonly (long Seq, long Received, int Told) NoChange = (0, 1, 1);

    // How far the call moved the seq, the seq of the next state the window received and the observers were told, all
    // counted from a blackout sent just before the call.
    protected async Task<(long Seq, long Received, int Told)> ChangeAsync(string deck, PresentationStates window, Func<Task> call)
    {
        var slide = (await StateAsync(deck)).GetProperty("slide").GetInt32();
        var marker = Seq(await window.UpdateAsync(deck, slide, 0, black: true));
        await NextAtLeastAsync(window, marker);
        Told(deck);

        await call();
        var after = Seq(await StateAsync(deck));
        await window.UpdateAsync(deck, slide, 0);
        var received = Seq(await window.NextAsync());

        return (after - marker, received - marker, Told(deck).Count);
    }

    // The first state the window receives with at least this seq.
    protected static async Task<JsonElement> NextAtLeastAsync(PresentationStates window, long seq)
    {
        var state = await window.NextAsync();
        while (Seq(state) < seq)
        {
            state = await window.NextAsync();
        }
        return state;
    }
}
