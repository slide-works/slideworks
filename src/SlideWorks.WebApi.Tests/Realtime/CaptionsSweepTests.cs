using System.Reflection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

// The sweep host survives a live-state outage, and the reconnect timers of CaptionsReconnectSweep leave no entry behind.
[TestFixture]
public class CaptionsSweepTests
{
    private const string DECK = "deck-1";

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
    private readonly Guid _run = Guid.NewGuid();
    private CaptionsRig _rig = null!;
    private readonly CollectedLogger<CaptionsReconnectSweep> _sweepLog = new();
    private CaptionsReconnectSweep _sweep = null!;

    [SetUp]
    public void Create()
    {
        _rig = new CaptionsRig(_clock);
        _sweep = new CaptionsReconnectSweep(_rig.Room, new CaptionSink(), _rig.Gate, new InMemoryLivePods(), _clock, _sweepLog);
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

        await Bounded.AwaitAsync(_sweepLog.Messages.WhenAsync(SpentCountdowns(1)), "the timer to be spent", Gate.DefaultLimit);
        TimerEntries(_sweep).ShouldBe(0);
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
        await Bounded.AwaitAsync(_sweepLog.Messages.WhenAsync(SpentCountdowns(1)), "the first timer to be spent", Gate.DefaultLimit);
        TimerEntries(_sweep).ShouldBe(1);

        _clock.Advance(CaptionsReconnectSweep.GRACE);

        await Bounded.AwaitAsync(_sweepLog.Messages.WhenAsync(SpentCountdowns(2)), "the replacement timer to be spent", Gate.DefaultLimit);
        (await _rig.Room.CurrentAsync(DECK)).State.ShouldBe(CaptionsRunState.Off);
        (await _rig.Room.DecksAsync()).ShouldBeEmpty();
    }

    // The sweep read the room under the deck's lease, then paused; a newer write landed before its tombstone. The tombstone is
    // written against the version it read, so it is refused (C5) and the newer room stands.
    [Test]
    public async Task SweepAsync_WhenANewerWriteLandsAfterTheRoomWasRead_ShouldRefuseTheTombstoneAndLeaveTheNewerRoom()
    {
        var gate = new Gate();
        var log = new CollectedLogger<CaptionsReconnectSweep>();
        var stale = new CaptionsReconnectSweep(new GatedCaptionsRoom(_rig.Room, gate), new CaptionSink(), _rig.Gate, new InMemoryLivePods(), _clock, log);
        await _rig.Room.SetAsync(DECK, Reconnecting(_run, _clock.GetUtcNow().AddMinutes(-1)));
        gate.Arm(GatedCaptionsRoom.CURRENT);
        try
        {
            var sweeping = stale.SweepAsync();
            await gate.EnteredAsync();
            var resumed = await _rig.Room.SetAsync(DECK, (await _rig.Room.CurrentAsync(DECK)) with { State = CaptionsRunState.Live, ReconnectDeadlineMs = null });
            gate.Release();
            await Bounded.AwaitAsync(sweeping, "the stale sweep", Gate.DefaultLimit);

            (await _rig.Room.CurrentAsync(DECK)).Version.ShouldBe(resumed.Version);
        }
        finally
        {
            gate.Release();
            stale.Dispose();
        }

        (await _rig.Room.CurrentAsync(DECK)).State.ShouldBe(CaptionsRunState.Live);
        (await _rig.Room.DecksAsync()).ShouldBe([DECK]);
        log.Messages.Items.ShouldContain(message => message.Contains(nameof(LiveUnavailableException)));
    }

    private static Func<IReadOnlyList<string>, bool> SpentCountdowns(int count) => messages => messages.Count(message => message.Contains("is spent")) >= count;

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
