using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Presenting;

// The countdown tests' host with wheels on it (SW-623 C4): the draw is the test's, and the asks for a deck's presentation
// lock are counted. PresentingSeed's slide 2 is made a wheel by writing its row.
public abstract class WheelFixture : CountdownFixture
{
    protected const int WHEEL = 2;

    protected static readonly string[] Four = ["Ben", "Noor", "Ploy", "Mateo"];

    private readonly TestDraw _draw = new();
    private readonly AskedLocks _asked = new();

    protected override Action<IServiceCollection>? ConfigureTestServices
    {
        get
        {
            var countdowns = base.ConfigureTestServices!;
            return services =>
            {
                countdowns(services);
                services.AddSingleton<IWheelDraw>(_draw);
                services.Decorate<ILiveLocks>((_, inner) => _asked.Over(inner));
            };
        }
    }

    // The picks of the spins to come, each a place among the entries still on. A spin nobody planned throws.
    protected FixedWheelDraw Draw => _draw.Queued;

    [SetUp]
    public void ForgetQueuedPicks() => _draw.Queued = new FixedWheelDraw();

    // Completes when the deck's presentation lock has been asked for this many times from now.
    protected Task LockAskedAsync(string deck, int times) => _asked.Expect(LiveKeys.PresentLock(deck), times);

    // The deck's presentation lock, held by the test so that the calls sent meanwhile are all on their way before one runs.
    protected Task<IAsyncDisposable> HoldLockAsync(string deck)
        => Factory.Services.GetRequiredService<ILiveLocks>().AcquireAsync(LiveKeys.PresentLock(deck));

    // A deck whose slide 2 is a wheel of these entries. Key is the wheel's.
    protected async Task<(string Deck, string Key)> WheelDeckAsync(string[]? entries = null, string after = "remove")
    {
        var (deck, _) = await DeckAsync();
        return (deck, await StoreWheelAsync(deck, WHEEL, entries ?? Four, after));
    }

    protected async Task<string> StoreWheelAsync(string deck, int slide, string[] entries, string after = "remove")
    {
        var slots = JsonSerializer.Serialize(new { headline = "Who goes first?", entries, after });
        var key = await StoreTimerAsync(deck, slide, null, "wheel", slots);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == slide - 1);
        row.Steps = 1;
        await db.SaveChangesAsync();
        return key;
    }

    // Comes to the wheel from slide 1 and presses Next, which spins to the entry at this place.
    protected async Task<JsonElement> SpinAsync(PresentationStates presenter, string deck, int pick)
    {
        Draw.Queue(pick);
        await presenter.UpdateAsync(deck, WHEEL, 0);
        return await presenter.UpdateAsync(deck, WHEEL, 1);
    }

    // The spin's five seconds pass.
    protected void Land() => Clock.Advance(TimeSpan.FromSeconds(6));

    protected static object Command(string command, string key, int? index = null) => new { command, key, index };

    protected static int Step(JsonElement state) => state.GetProperty("step").GetInt32();

    protected static JsonElement Wheel(JsonElement state) => state.GetProperty("wheel");

    protected static bool HasWheel(JsonElement state) => state.TryGetProperty("wheel", out _);

    protected static bool Spinning(JsonElement state) => Wheel(state).TryGetProperty("spin", out _);

    protected static long SpinId(JsonElement state) => Wheel(state).GetProperty("spin").GetProperty("id").GetInt64();

    protected static string? Last(JsonElement state)
        => Wheel(state).TryGetProperty("last", out var last) ? last.GetProperty("name").GetString() : null;

    protected static IEnumerable<string?> Before(JsonElement state)
        => Wheel(state).GetProperty("before").EnumerateArray().Select(name => name.GetString());

    protected static IEnumerable<int> Off(JsonElement state)
        => Wheel(state).GetProperty("off").EnumerateArray().Select(index => index.GetInt32());

    private sealed class TestDraw : IWheelDraw
    {
        public FixedWheelDraw Queued { get; set; } = new();

        public int Pick(int count) => Queued.Pick(count);

        public double Land() => Queued.Land();
    }

    private sealed class AskedLocks : ILiveLocks
    {
        private ILiveLocks _inner = null!;
        private string? _name;
        private int _left;
        private TaskCompletionSource _reached = new();

        public AskedLocks Over(ILiveLocks inner)
        {
            _inner = inner;
            return this;
        }

        public async Task Expect(string name, int times)
        {
            var reached = _reached = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            (_name, _left) = (name, times);
            if (await Task.WhenAny(reached.Task, Task.Delay(Gate.DefaultLimit)) != reached.Task)
            {
                throw new TimeoutException($"The lock {name} was not asked for {times} times.");
            }
        }

        public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        {
            var acquiring = _inner.AcquireAsync(name, ct);
            if (name == _name && Interlocked.Decrement(ref _left) == 0)
            {
                _reached.TrySetResult();
            }
            return acquiring;
        }
    }
}
