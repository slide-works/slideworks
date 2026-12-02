using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Realtime;

// The gate is the ILiveLocks lock captions:<deck id> (C9): one holder per deck, decks apart.
[TestFixture]
[CancelAfter(10000)]
public class CaptionsDeckGateTests
{
    private static CaptionsDeckGate NewGate() => new(new InMemoryLiveLocks(TimeProvider.System, LiveLockTiming.Default));

    [Test]
    public async Task LockAsync_WhenAnotherCallerWaits_ShouldWaitForTheHolder()
    {
        var gate = NewGate();
        var first = await gate.LockAsync("deck-1");
        var waiting = gate.LockAsync("deck-1");
        waiting.IsCompleted.ShouldBeFalse();

        await first.DisposeAsync();
        var second = await waiting;

        await second.DisposeAsync();
    }

    [Test]
    public async Task LockAsync_WhenDecksDiffer_ShouldNotBlockEachOther()
    {
        var gate = NewGate();
        await using var a = await gate.LockAsync("deck-1");

        await using var b = await gate.LockAsync("deck-2");

        b.ShouldNotBeNull();
    }

    [Test]
    public async Task LockAsync_ShouldTakeTheLockNamedForTheDeckInTheLivePrimitives()
    {
        var locks = new InMemoryLiveLocks(TimeProvider.System, new LiveLockTiming(TimeSpan.FromSeconds(1), TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(200)));
        var gate = new CaptionsDeckGate(locks);
        await using var held = await gate.LockAsync("deck-1");

        await Should.ThrowAsync<LiveUnavailableException>(() => locks.AcquireAsync(LiveKeys.CaptionsLock("deck-1")));
    }
}
