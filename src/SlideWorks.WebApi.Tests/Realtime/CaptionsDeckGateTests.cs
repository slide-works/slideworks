using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Realtime;

[TestFixture]
[CancelAfter(10000)]
public class CaptionsDeckGateTests
{
    [Test]
    public async Task LockAsync_WhenReleased_ShouldRemoveTheDecksEntry()
    {
        var gate = new CaptionsDeckGate();

        await using (await gate.LockAsync("deck-1"))
        {
            gate.ActiveCount.ShouldBe(1);
        }

        gate.ActiveCount.ShouldBe(0);
    }

    [Test]
    public async Task LockAsync_WhenAnotherCallerWaits_ShouldKeepTheEntryUntilTheLastLeaves()
    {
        var gate = new CaptionsDeckGate();
        var first = await gate.LockAsync("deck-1");
        var waiting = gate.LockAsync("deck-1");
        waiting.IsCompleted.ShouldBeFalse();

        await first.DisposeAsync();
        var second = await waiting;
        gate.ActiveCount.ShouldBe(1);
        await second.DisposeAsync();

        gate.ActiveCount.ShouldBe(0);
    }

    [Test]
    public async Task LockAsync_WhenDecksDiffer_ShouldNotBlockEachOther()
    {
        var gate = new CaptionsDeckGate();
        await using var a = await gate.LockAsync("deck-1");

        await using var b = await gate.LockAsync("deck-2");

        gate.ActiveCount.ShouldBe(2);
    }

    [Test]
    public async Task UntilUsersAsync_WhenAnotherCallerQueues_ShouldCompleteOnlyOnceItHas()
    {
        var gate = new CaptionsDeckGate();
        var held = await gate.LockAsync("deck-1");
        var queued = gate.UntilUsersAsync("deck-1", 2);
        queued.IsCompleted.ShouldBeFalse();

        var waiting = gate.LockAsync("deck-1");
        await queued;

        waiting.IsCompleted.ShouldBeFalse();
        gate.UntilUsersAsync("deck-1", 1).IsCompleted.ShouldBeTrue();
        await held.DisposeAsync();
        await (await waiting).DisposeAsync();
        gate.ActiveCount.ShouldBe(0);
    }
}
