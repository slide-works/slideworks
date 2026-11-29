using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// CaptionsRoom.Changed (SW-884 L9): every handler runs from a snapshot, and one that throws harms neither Set nor the others.
[TestFixture]
public class CaptionsRoomChangedTests
{
    private const string DECK = "deck-1";

    private static readonly CaptionsRoomState Live = new(CaptionsRunState.Live, null, ["en"], false, Guid.NewGuid(), "connection-1", Guid.NewGuid(), "Sam", 0);

    [Test]
    public void Set_WhenAHandlerThrows_ShouldRunTheOthersCompleteAndLog()
    {
        var log = new CollectedLogger<CaptionsRoom>();
        var room = new CaptionsRoom(log);
        var seen = new List<string>();
        room.Changed += (_, _) => seen.Add("first");
        room.Changed += (_, _) => throw new InvalidOperationException("handler failed");
        room.Changed += (_, _) => seen.Add("third");

        var stored = room.Set(DECK, Live);

        stored.ShouldBe(Live);
        seen.ShouldBe(["first", "third"]);
        room.Current(DECK).ShouldBe(Live);
        log.Messages.Items.ShouldContain(message => message.Contains(DECK) && message.Contains("handler failed"));
    }

    [Test]
    public void Set_WhenAHandlerUnsubscribesAnotherDuringInvoke_ShouldStillRunTheSnapshotThenSkipItNextTime()
    {
        var room = new CaptionsRoom();
        var seen = new List<string>();
        Action<string, CaptionsRoomState> second = (_, _) => seen.Add("second");
        room.Changed += (_, _) =>
        {
            seen.Add("first");
            room.Changed -= second;
        };
        room.Changed += second;

        room.Set(DECK, Live);
        room.Set(DECK, Live);

        seen.ShouldBe(["first", "second", "first"]);
    }

    [Test]
    public void Set_WhenAHandlerSubscribesAnotherDuringInvoke_ShouldRunItFromTheNextSet()
    {
        var room = new CaptionsRoom();
        var seen = new List<string>();
        Action<string, CaptionsRoomState> late = (_, _) => seen.Add("late");
        var added = false;
        room.Changed += (_, _) =>
        {
            seen.Add("first");
            if (!added)
            {
                added = true;
                room.Changed += late;
            }
        };

        room.Set(DECK, Live);
        room.Set(DECK, Live);

        seen.ShouldBe(["first", "first", "late"]);
    }
}
