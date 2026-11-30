using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Realtime;

// CaptionHistory (C5): the last three finals per deck and language group, oldest first, dropped with the run.
[TestFixture]
public class CaptionHistoryTests
{
    private const string DECK = "deck-1";

    private static CaptionsRoomState LiveRun(Guid runId) => new(CaptionsRunState.Live, null, ["en"], false, runId, "connection-1", Guid.NewGuid(), "Sam", 0);

    private static CaptionLine Line(long seq, string group, int revision = 0, CaptionKind kind = CaptionKind.Final, string deck = DECK)
        => new(deck, seq, kind, "th", "en", $"line {seq} r{revision}", true, 1) { Group = group, Revision = revision };

    [Test]
    public void Add_WhenMoreThanThreeFinals_ShouldKeepTheLastThreeOldestFirst()
    {
        var history = new CaptionHistory(new CaptionsRoom());

        foreach (var seq in new long[] { 1, 2, 3, 4 })
        {
            history.Add(Line(seq, "g-th"));
        }

        history.Recent(DECK, "g-th").Select(line => line.Seq).ShouldBe([2L, 3L, 4L]);
    }

    [Test]
    public void Add_WhenSeqArrivesOutOfOrder_ShouldKeepThemBySeq()
    {
        var history = new CaptionHistory(new CaptionsRoom());

        history.Add(Line(5, "g-th"));
        history.Add(Line(3, "g-th"));
        history.Add(Line(4, "g-th"));

        history.Recent(DECK, "g-th").Select(line => line.Seq).ShouldBe([3L, 4L, 5L]);
    }

    [Test]
    public void Add_WhenSameSeqWithHigherRevision_ShouldReplaceIt()
    {
        var history = new CaptionHistory(new CaptionsRoom());
        history.Add(Line(1, "g-th"));

        history.Add(Line(1, "g-th", revision: 1));

        history.Recent(DECK, "g-th").Select(line => (line.Seq, line.Revision)).ShouldBe([(1L, 1)]);
    }

    [Test]
    public void Add_WhenSameSeqWithLowerOrEqualRevision_ShouldKeepTheKeptOne()
    {
        var history = new CaptionHistory(new CaptionsRoom());
        history.Add(Line(1, "g-th", revision: 2));

        history.Add(Line(1, "g-th", revision: 1));
        history.Add(Line(1, "g-th", revision: 2));

        history.Recent(DECK, "g-th").Select(line => line.Revision).ShouldBe([2]);
    }

    [Test]
    public void Add_WhenDifferentGroups_ShouldKeepEachGroupApart()
    {
        var history = new CaptionHistory(new CaptionsRoom());

        history.Add(Line(1, "g-th"));
        history.Add(Line(2, "g-en"));

        history.Recent(DECK, "g-th").Select(line => line.Seq).ShouldBe([1L]);
        history.Recent(DECK, "g-en").Select(line => line.Seq).ShouldBe([2L]);
        history.Recent(DECK, "g-ja").ShouldBeEmpty();
        history.Recent("deck-2", "g-th").ShouldBeEmpty();
    }

    [Test]
    public void Add_WhenPartialOrNoGroup_ShouldIgnoreIt()
    {
        var history = new CaptionHistory(new CaptionsRoom());

        history.Add(Line(1, "g-th", kind: CaptionKind.Partial));
        history.Add(Line(2, "g-th") with { Group = null });

        history.Recent(DECK, "g-th").ShouldBeEmpty();
    }

    [Test]
    public void Changed_WhenRoomGoesOff_ShouldClearThatDeckOnly()
    {
        var room = new CaptionsRoom();
        var run = Guid.NewGuid();
        room.Set(DECK, LiveRun(run));
        room.Set("deck-2", LiveRun(run));
        var history = new CaptionHistory(room);
        history.Add(Line(1, "g-th"));
        history.Add(Line(1, "g-th", deck: "deck-2"));

        room.Set(DECK, CaptionsRoomState.Off);

        history.Recent(DECK, "g-th").ShouldBeEmpty();
        history.Recent("deck-2", "g-th").Count.ShouldBe(1);
    }

    [Test]
    public void Changed_WhenRoomStartsANewRun_ShouldClearTheDeck()
    {
        var room = new CaptionsRoom();
        room.Set(DECK, LiveRun(Guid.NewGuid()));
        var history = new CaptionHistory(room);
        history.Add(Line(1, "g-th"));

        room.Set(DECK, LiveRun(Guid.NewGuid()));

        history.Recent(DECK, "g-th").ShouldBeEmpty();
    }

    [Test]
    public void Changed_WhenSameRunChangesState_ShouldKeepTheLines()
    {
        var room = new CaptionsRoom();
        var run = Guid.NewGuid();
        room.Set(DECK, LiveRun(run));
        var history = new CaptionHistory(room);
        history.Add(Line(1, "g-th"));

        room.Set(DECK, LiveRun(run) with { State = CaptionsRunState.Paused, PausedBy = CaptionsPausedBy.Speaker });

        history.Recent(DECK, "g-th").Count.ShouldBe(1);
    }
}
