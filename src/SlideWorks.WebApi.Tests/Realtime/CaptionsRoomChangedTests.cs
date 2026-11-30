using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// CaptionsRoom over ILiveStore (SW-884 L9, D16): what it stores, the CaptionsRoomChanged signal after each write, and the
// speaker index of this pod.
[TestFixture]
public class CaptionsRoomChangedTests
{
    private const string DECK = "deck-1";

    private static readonly CaptionsRoomState Live = new(CaptionsRunState.Live, null, ["en"], false, Guid.NewGuid(), "connection-1", Guid.NewGuid(), "Sam", 0);

    private CaptionsRig _rig = null!;

    private static Task Record(List<string> seen, string who, CaptionsRoomChanged changed)
    {
        seen.Add($"{who} {changed.DeckId}");
        return Task.CompletedTask;
    }

    [SetUp]
    public void Create() => _rig = new CaptionsRig();

    [TearDown]
    public void Dispose() => _rig.Dispose();

    [Test]
    public async Task SetAsync_ShouldSendCaptionsRoomChangedToEveryHandlerEvenWhenOneThrows()
    {
        var seen = new List<string>();
        using var first = _rig.Signals.Subscribe<CaptionsRoomChanged>(changed => Record(seen, "first", changed));
        using var failing = _rig.Signals.Subscribe<CaptionsRoomChanged>(_ => throw new InvalidOperationException("handler failed"));
        using var third = _rig.Signals.Subscribe<CaptionsRoomChanged>(changed => Record(seen, "third", changed));

        var stored = await _rig.Room.SetAsync(DECK, Live);

        stored.ShouldBe(Live with { SpeakerPodId = stored.SpeakerPodId, Version = stored.Version });
        seen.ShouldBe([$"first {DECK}", $"third {DECK}"]);
        (await _rig.Room.CurrentAsync(DECK)).State.ShouldBe(CaptionsRunState.Live);
    }

    [Test]
    public async Task SetAsync_WhenOff_ShouldStoreATombstoneDropTheListingAndSignal()
    {
        await _rig.Room.SetAsync(DECK, Live);
        (await _rig.Room.DecksAsync()).ShouldBe([DECK]);
        var signalled = 0;
        using var count = _rig.Signals.Subscribe<CaptionsRoomChanged>(_ => Task.FromResult(++signalled));

        await _rig.Room.SetAsync(DECK, CaptionsRoomState.Off);

        (await _rig.Room.CurrentAsync(DECK)).State.ShouldBe(CaptionsRunState.Off);
        (await _rig.Room.DecksAsync()).ShouldBeEmpty();
        (await _rig.Store.GetAsync<CaptionsRoomState>(LiveKeys.Captions(DECK)))!.Value.State.ShouldBe(CaptionsRunState.Off);
        signalled.ShouldBe(1);
    }

    [Test]
    public async Task SetAsync_WhenTheStateWasReadAndAnotherWriterMovedTheVersion_ShouldRefuse()
    {
        await _rig.Room.SetAsync(DECK, Live);
        var read = await _rig.Room.CurrentAsync(DECK);
        await _rig.Room.SetAsync(DECK, read with { LastFinalSeq = 5 });

        await Should.ThrowAsync<LiveUnavailableException>(() => _rig.Room.SetAsync(DECK, read with { LastFinalSeq = 9 }));

        (await _rig.Room.CurrentAsync(DECK)).LastFinalSeq.ShouldBe(5);
    }

    [Test]
    public async Task SetAsync_WhenOffIsWrittenFromAStaleRead_ShouldRefuseAndKeepTheNewerRoomListed()
    {
        await _rig.Room.SetAsync(DECK, Live);
        var stale = await _rig.Room.CurrentAsync(DECK);
        await _rig.Room.SetAsync(DECK, stale with { LastFinalSeq = 5 });

        await Should.ThrowAsync<LiveUnavailableException>(() => _rig.Room.SetAsync(DECK, stale with { State = CaptionsRunState.Off }));

        (await _rig.Room.CurrentAsync(DECK)).State.ShouldBe(CaptionsRunState.Live);
        (await _rig.Room.DecksAsync()).ShouldBe([DECK]);
    }

    [Test]
    public async Task SetAsync_WhenSpeakerHasNoPod_ShouldStampThisPodAndIndexTheSpeaker()
    {
        await _rig.Room.SetAsync(DECK, Live);

        (await _rig.Room.CurrentAsync(DECK)).SpeakerPodId.ShouldNotBeNull();
        _rig.Room.DecksSpokenBy("connection-1").ShouldBe([DECK]);
        _rig.Room.DecksSpokenBy("connection-2").ShouldBeEmpty();
    }

    [Test]
    public async Task SetAsync_WhenTheSpeakerChangesOrTheRoomGoesOff_ShouldUpdateTheIndex()
    {
        await _rig.Room.SetAsync(DECK, Live);

        await _rig.Room.SetAsync(DECK, (await _rig.Room.CurrentAsync(DECK)) with { SpeakerConnectionId = "connection-2" });
        _rig.Room.DecksSpokenBy("connection-1").ShouldBeEmpty();
        _rig.Room.DecksSpokenBy("connection-2").ShouldBe([DECK]);

        await _rig.Room.SetAsync(DECK, CaptionsRoomState.Off);
        _rig.Room.DecksSpokenBy("connection-2").ShouldBeEmpty();
    }
}
