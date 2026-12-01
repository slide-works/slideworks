using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

// CaptionHistory (C5): the last three finals per deck and language group, oldest first, kept with the run id and honoured only while
// the room is live in that run.
[TestFixture]
public class CaptionHistoryTests
{
    private const string DECK = "deck-1";

    private readonly Guid _run = Guid.NewGuid();
    private CaptionsRig _rig = null!;

    private CaptionHistory History => _rig.History;

    private static CaptionsRoomState LiveRun(Guid runId) => new(CaptionsRunState.Live, null, ["en"], false, runId, "connection-1", Guid.NewGuid(), "Sam", 0);

    private static CaptionLine Line(long seq, string group, int revision = 0, CaptionKind kind = CaptionKind.Final, string deck = DECK)
        => new(deck, seq, kind, "th", "en", $"line {seq} r{revision}", true, 1) { Group = group, Revision = revision };

    [SetUp]
    public async Task LiveRoomAsync()
    {
        _rig = new CaptionsRig();
        await _rig.Room.SetAsync(DECK, LiveRun(_run));
    }

    [TearDown]
    public void Dispose() => _rig.Dispose();

    [Test]
    public async Task AddAsync_WhenMoreThanThreeFinals_ShouldKeepTheLastThreeOldestFirst()
    {
        foreach (var seq in new long[] { 1, 2, 3, 4 })
        {
            await History.AddAsync(Line(seq, "g-th"), _run);
        }

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Seq).ShouldBe([2L, 3L, 4L]);
    }

    [Test]
    public async Task AddAsync_WhenSeqArrivesOutOfOrder_ShouldKeepThemBySeq()
    {
        await History.AddAsync(Line(5, "g-th"), _run);
        await History.AddAsync(Line(3, "g-th"), _run);
        await History.AddAsync(Line(4, "g-th"), _run);

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Seq).ShouldBe([3L, 4L, 5L]);
    }

    [Test]
    public async Task AddAsync_WhenSameSeqWithHigherRevision_ShouldReplaceIt()
    {
        await History.AddAsync(Line(1, "g-th"), _run);

        await History.AddAsync(Line(1, "g-th", revision: 1), _run);

        (await History.RecentAsync(DECK, "g-th")).Select(line => (line.Seq, line.Revision)).ShouldBe([(1L, 1)]);
    }

    [Test]
    public async Task AddAsync_WhenSameSeqWithLowerOrEqualRevision_ShouldKeepTheKeptOne()
    {
        await History.AddAsync(Line(1, "g-th", revision: 2), _run);

        await History.AddAsync(Line(1, "g-th", revision: 1), _run);
        await History.AddAsync(Line(1, "g-th", revision: 2), _run);

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Revision).ShouldBe([2]);
    }

    [Test]
    public async Task AddAsync_WhenDifferentGroups_ShouldKeepEachGroupApart()
    {
        await _rig.Room.SetAsync("deck-2", LiveRun(_run));

        await History.AddAsync(Line(1, "g-th"), _run);
        await History.AddAsync(Line(2, "g-en"), _run);

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Seq).ShouldBe([1L]);
        (await History.RecentAsync(DECK, "g-en")).Select(line => line.Seq).ShouldBe([2L]);
        (await History.RecentAsync(DECK, "g-ja")).ShouldBeEmpty();
        (await History.RecentAsync("deck-2", "g-th")).ShouldBeEmpty();
    }

    [Test]
    public async Task AddAsync_WhenPartialOrNoGroup_ShouldIgnoreIt()
    {
        await History.AddAsync(Line(1, "g-th", kind: CaptionKind.Partial), _run);
        await History.AddAsync(Line(2, "g-th") with { Group = null }, _run);

        (await History.RecentAsync(DECK, "g-th")).ShouldBeEmpty();
    }

    [Test]
    public async Task RecentAsync_ShouldGiveTheLinesTheirGroupAndDeck()
    {
        await History.AddAsync(Line(1, "g-th"), _run);

        (await History.RecentAsync(DECK, "g-th")).Select(line => (line.Group, line.DeckId)).ShouldBe([("g-th", DECK)]);
    }

    [Test]
    public async Task Changed_WhenRoomGoesOff_ShouldClearThatDeckOnly()
    {
        await _rig.Room.SetAsync("deck-2", LiveRun(_run));
        await History.AddAsync(Line(1, "g-th"), _run);
        await History.AddAsync(Line(1, "g-th", deck: "deck-2"), _run);

        await _rig.Room.SetAsync(DECK, CaptionsRoomState.Off);

        (await History.RecentAsync(DECK, "g-th")).ShouldBeEmpty();
        (await History.RecentAsync("deck-2", "g-th")).Count.ShouldBe(1);
    }

    [Test]
    public async Task Changed_WhenRoomStartsANewRun_ShouldClearTheDeck()
    {
        await History.AddAsync(Line(1, "g-th"), _run);

        await _rig.Room.SetAsync(DECK, LiveRun(Guid.NewGuid()));

        (await History.RecentAsync(DECK, "g-th")).ShouldBeEmpty();
    }

    [Test]
    public async Task Changed_WhenSameRunChangesState_ShouldKeepTheLines()
    {
        await History.AddAsync(Line(1, "g-th"), _run);

        await _rig.Room.SetAsync(DECK, LiveRun(_run) with { State = CaptionsRunState.Paused, PausedBy = CaptionsPausedBy.Speaker });

        (await History.RecentAsync(DECK, "g-th")).Count.ShouldBe(1);
    }

    [Test]
    public async Task AddAsync_WhenTheNextRunWritesFirst_ShouldReplaceTheOlderRunsLines()
    {
        await History.AddAsync(Line(1, "g-th"), _run);
        await History.AddAsync(Line(2, "g-th"), _run);
        var next = Guid.NewGuid();
        await _rig.Room.SetAsync(DECK, LiveRun(next));

        await History.AddAsync(Line(1, "g-th"), next);

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Seq).ShouldBe([1L]);
    }

    [Test]
    public async Task AddAsync_WhenADelayedWriteOfTheOlderRunArrivesAfterTheNewRunsOwn_ShouldKeepTheNewRunsLines()
    {
        var next = Guid.NewGuid();
        await _rig.Room.SetAsync(DECK, LiveRun(next));
        await History.AddAsync(Line(1, "g-th"), next);

        await History.AddAsync(Line(7, "g-th"), _run);

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Seq).ShouldBe([1L]);
    }

    [Test]
    public async Task RecentAsync_WhenRoomWentOffAndLiveAgain_ShouldNotShowTheEarlierRunsLines()
    {
        await History.AddAsync(Line(1, "g-th"), _run);
        await _rig.Room.SetAsync(DECK, CaptionsRoomState.Off);

        await _rig.Room.SetAsync(DECK, LiveRun(Guid.NewGuid()));

        (await History.RecentAsync(DECK, "g-th")).ShouldBeEmpty();
    }

    // The writer's lease lapsed while it was paused between its read and its write; another pod's newer write landed meanwhile.
    [Test]
    public async Task AddAsync_WhenANewerWriteLandsBetweenTheReadAndTheWrite_ShouldBeRefusedAndOverwriteNothing()
    {
        await History.AddAsync(Line(1, "g-th"), _run);
        var gate = new Gate();
        var stale = new CaptionHistory(_rig.Room, new ReadGatedLiveStore(_rig.Store, gate));
        gate.Arm(LiveKeys.CaptionsHistory(DECK, "g-th"));
        try
        {
            var staleWrite = stale.AddAsync(Line(2, "g-th"), _run);
            await gate.EnteredAsync();
            await History.AddAsync(Line(9, "g-th"), _run);
            gate.Release();

            await Should.ThrowAsync<LiveUnavailableException>(() => Bounded.AwaitAsync(staleWrite, "the stale history write", Gate.DefaultLimit));
        }
        finally
        {
            gate.Release();
        }

        (await History.RecentAsync(DECK, "g-th")).Select(line => line.Seq).ShouldBe([1L, 9L]);
    }
}
