using System.Reflection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The sweep host survives a live-state outage, and the reconnect timers of CaptionsReconnectSweep leave no entry behind.
[TestFixture]
public class CaptionsSweepTests
{
    private const string DECK = "deck-1";

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
    private readonly Guid _run = Guid.NewGuid();
    private CaptionsRig _rig = null!;
    private CaptionsReconnectSweep _sweep = null!;

    [SetUp]
    public void Create()
    {
        _rig = new CaptionsRig(_clock);
        _sweep = new CaptionsReconnectSweep(_rig.Room, new CaptionSink(), _rig.Gate, new InMemoryLivePods(), _clock, NullLogger<CaptionsReconnectSweep>.Instance);
    }

    [TearDown]
    public void Dispose()
    {
        _sweep.Dispose();
        _rig.Dispose();
    }

    [Test]
    public async Task TickAsync_WhenLiveStateIsUnavailable_ShouldLogAndReturnSoTheServiceKeepsRunning()
    {
        var logger = new CollectedLogger<CaptionsSweepHost>();
        var sweep = new CaptionsReconnectSweep(new UnavailableRoom(), new CaptionSink(), _rig.Gate, new InMemoryLivePods(), _clock, NullLogger<CaptionsReconnectSweep>.Instance);
        var host = new CaptionsSweepHost(sweep, logger);

        await Should.NotThrowAsync(host.TickAsync);
        await Should.NotThrowAsync(host.TickAsync);

        logger.Messages.Items.Count(message => message.Contains("could not reach live state")).ShouldBe(2);
    }

    [Test]
    public async Task Fire_WhenTheTimerFindsTheRoomResumed_ShouldDropItsOwnEntry()
    {
        await _rig.Room.SetAsync(DECK, Reconnecting(_run, _clock.GetUtcNow().AddHours(1)));
        _sweep.Watch(DECK, _run);
        TimerEntries(_sweep).ShouldBe(1);

        _clock.Advance(CaptionsReconnectSweep.GRACE);

        await Eventually.HoldsAsync(() => Task.FromResult(TimerEntries(_sweep) == 0), "the spent timer drops its entry");
        (await _rig.Room.CurrentAsync(DECK)).State.ShouldBe(CaptionsRunState.Reconnecting);
    }

    // The first timer fires and waits for the deck's gate; a later drop replaces its countdown meanwhile. The first, finding a later
    // deadline, must not remove the replacement: the replacement then fires and turns the room off.
    [Test]
    public async Task Fire_WhenANewerCountdownReplacedIt_ShouldLeaveTheReplacementInPlace()
    {
        var start = _clock.GetUtcNow();
        await _rig.Room.SetAsync(DECK, Reconnecting(_run, start + (CaptionsReconnectSweep.GRACE * 2)));
        _sweep.Watch(DECK, _run);
        var held = await _rig.Gate.LockAsync(DECK);
        _clock.Advance(CaptionsReconnectSweep.GRACE);
        _sweep.Watch(DECK, _run);
        await held.DisposeAsync();

        _clock.Advance(CaptionsReconnectSweep.GRACE);

        await Eventually.HoldsAsync(async () => (await _rig.Room.CurrentAsync(DECK)).State == CaptionsRunState.Off, "the replacement timer turns the room off");
        (await _rig.Room.DecksAsync()).ShouldBeEmpty();
    }

    private static CaptionsRoomState Reconnecting(Guid run, DateTimeOffset deadline)
        => new(CaptionsRunState.Reconnecting, null, ["en"], false, run, "connection-1", Guid.NewGuid(), "Sam", 0, "pod-1", deadline.ToUnixTimeMilliseconds());

    private static int TimerEntries(CaptionsReconnectSweep sweep)
    {
        var timers = typeof(CaptionsReconnectSweep).GetField("_timers", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(sweep)!;
        return (int)timers.GetType().GetProperty("Count")!.GetValue(timers)!;
    }

    private sealed class UnavailableRoom : ICaptionsRoom
    {
        public Task<CaptionsRoomState> CurrentAsync(string deckId) => throw Unavailable();

        public Task<CaptionsRoomState> SetAsync(string deckId, CaptionsRoomState state) => throw Unavailable();

        public IReadOnlyList<string> DecksSpokenBy(string connectionId) => [];

        public Task<IReadOnlyList<string>> DecksAsync() => throw Unavailable();

        private static LiveUnavailableException Unavailable() => new("Redis is down.", null);
    }
}
