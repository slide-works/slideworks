using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.LiveState;

// What every ILiveLocks does (C5), on the in-memory and the Redis implementation. The timings are short so the Redis run
// is quick; the fake clock moves the in-memory wait on, and does nothing to Redis, which waits in real time.
public abstract class LiveLocksContract
{
    protected FakeTimeProvider Clock { get; } = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    protected abstract ILiveLocks CreateLocks(LiveLockTiming timing);

    protected static string Name() => $"test:{Guid.NewGuid():N}";

    [Test]
    public async Task Acquire_WhenHeld_ShouldWaitForRelease()
    {
        var locks = CreateLocks(new LiveLockTiming(TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60)));
        var name = Name();
        var order = new List<string>();
        var holder = await locks.AcquireAsync(name);

        var waiter = Task.Run(async () =>
        {
            await using var _ = await locks.AcquireAsync(name);
            order.Add("waiter");
        });
        order.Add("holder");
        await holder.DisposeAsync();
        await waiter.BoundedAsync();

        order.ShouldBe(["holder", "waiter"]);
    }

    // A presenter's move waits for the same lock as every guest who is joining, so it must not lose its turn to joins that
    // asked after it.
    [Test]
    public async Task Acquire_WhenSeveralWait_ShouldServeThemInTheOrderTheyAsked()
    {
        var locks = CreateLocks(new LiveLockTiming(TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60)));
        var name = Name();
        var served = new List<int>();
        var holder = await locks.AcquireAsync(name);

        var waiters = Enumerable.Range(0, 20).Select(ServeAsync).ToList();
        await holder.DisposeAsync();
        await Task.WhenAll(waiters).BoundedAsync();

        served.ShouldBe(Enumerable.Range(0, 20));

        async Task ServeAsync(int n)
        {
            await using var _ = await locks.AcquireAsync(name);
            served.Add(n);
        }
    }

    [Test]
    public async Task Acquire_WhenTokenIsAlreadyCancelled_ShouldThrowEvenIfTheLockIsFree()
    {
        var locks = CreateLocks(new LiveLockTiming(TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(60)));
        var name = Name();
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => locks.AcquireAsync(name, cancelled.Token));

        await using var free = await locks.AcquireAsync(name);
        free.ShouldNotBeNull("the refused call must not have taken the lock");
    }

    // The lease is a third of the wait, and the wait is long enough for three leases to lapse if nothing renewed it.
    [Test]
    public async Task Acquire_WhenHolderOutlivesTheLease_ShouldStillExcludeOthers()
    {
        var timing = new LiveLockTiming(TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(100), TimeSpan.FromMilliseconds(900));
        var locks = CreateLocks(timing);
        var name = Name();
        await using var holder = await locks.AcquireAsync(name);

        var waiting = locks.AcquireAsync(name);
        Clock.Advance(timing.WaitLimit + TimeSpan.FromSeconds(1));

        await Should.ThrowAsync<LiveUnavailableException>(() => waiting.BoundedAsync());
    }

    [Test]
    public async Task Acquire_WhenWaitingPastTheLimit_ShouldThrowLiveUnavailable()
    {
        var timing = new LiveLockTiming(TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(10), TimeSpan.FromMilliseconds(150));
        var locks = CreateLocks(timing);
        var name = Name();
        await using var holder = await locks.AcquireAsync(name);

        var waiting = locks.AcquireAsync(name);
        Clock.Advance(timing.WaitLimit + TimeSpan.FromSeconds(1));

        await Should.ThrowAsync<LiveUnavailableException>(() => waiting.BoundedAsync());
    }

    [Test]
    public async Task Acquire_WhenReleased_ShouldBeFreeForTheNextHolder()
    {
        var locks = CreateLocks(LiveLockTiming.Default);
        var name = Name();

        await (await locks.AcquireAsync(name)).DisposeAsync();

        await using var next = await locks.AcquireAsync(name).BoundedAsync();

        next.ShouldNotBeNull();
    }

    [Test]
    public async Task Acquire_WhenNamesDiffer_ShouldNotExcludeEachOther()
    {
        var locks = CreateLocks(LiveLockTiming.Default);

        await using var first = await locks.AcquireAsync(Name());
        await using var second = await locks.AcquireAsync(Name()).BoundedAsync();

        second.ShouldNotBeNull();
    }
}
