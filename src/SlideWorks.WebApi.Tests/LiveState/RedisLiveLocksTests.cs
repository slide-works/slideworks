using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
[NeedsRedis]
public class RedisLiveLocksTests : LiveLocksContract
{
    private readonly List<RedisHost> _hosts = [];
    private readonly List<RedisLiveLocks> _created = [];

    protected override ILiveLocks CreateLocks(LiveLockTiming timing) => Create(new RedisHost(), timing);

    // A pod that holds a lock and then stops renewing it, as a paused or dead one does: nothing is released, so only the
    // lease frees the lock for another pod.
    [Test]
    public async Task Acquire_WhenHolderStopsRenewing_ShouldFreeAfterTheLease()
    {
        var timing = new LiveLockTiming(TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(100), TimeSpan.FromSeconds(8));
        var first = new RedisHost();
        var holderPod = Create(first, timing);
        var otherPod = Create(new RedisHost(first.ConnectionString), timing);
        var name = Name();
        _ = await holderPod.AcquireAsync(name);

        await holderPod.DisposeAsync();

        await using var taken = await otherPod.AcquireAsync(name).BoundedAsync();

        taken.ShouldNotBeNull();
    }

    // One pod always has callers waiting, as when a room joins on it, and passes the lock along its own line. The other pod's
    // caller, a presenter's move, must still get it well inside the wait limit.
    [Test]
    public async Task Acquire_WhenAnotherPodNeverStopsAsking_ShouldStillGetATurn()
    {
        var first = new RedisHost();
        var busyPod = Create(first, LiveLockTiming.Default);
        var otherPod = Create(new RedisHost(first.ConnectionString), LiveLockTiming.Default);
        var name = Name();
        using var stop = new CancellationTokenSource();
        var busy = Enumerable.Range(0, 40).Select(_ => KeepAskingAsync()).ToList();
        var waits = new List<TimeSpan>();

        for (var n = 0; n < 10; n++)
        {
            // A turn at the back of the busy pod's line, so the other pod asks while that line is moving and not right after its
            // own release, when the lock is free.
            await (await busyPod.AcquireAsync(name)).DisposeAsync();
            var asked = TimeProvider.System.GetTimestamp();
            await using (await otherPod.AcquireAsync(name))
            {
                waits.Add(TimeProvider.System.GetElapsedTime(asked));
            }
        }
        await stop.CancelAsync();
        await Task.WhenAll(busy).BoundedAsync();

        waits.Max().ShouldBeLessThan(TimeSpan.FromSeconds(1), string.Join(", ", waits.Select(w => $"{w.TotalMilliseconds:F0} ms")));

        async Task KeepAskingAsync()
        {
            while (!stop.IsCancellationRequested)
            {
                await using var _ = await busyPod.AcquireAsync(name);
                // Held for many Redis calls, as a publish holds it, so the lock is seldom free when the other pod polls.
                for (var call = 0; call < 40; call++)
                {
                    await first.Calls.RunAsync(db => db.PingAsync());
                }
            }
        }
    }

    [OneTimeTearDown]
    public async Task DisposeHosts()
    {
        foreach (var locks in _created)
        {
            await locks.DisposeAsync();
        }
        foreach (var host in _hosts)
        {
            await host.DisposeAsync();
        }
    }

    private RedisLiveLocks Create(RedisHost host, LiveLockTiming timing)
    {
        _hosts.Add(host);
        var pods = new RedisLivePods(host.Calls, LivePodsTiming.Default, NullLogger<RedisLivePods>.Instance);
        var locks = new RedisLiveLocks(host.Calls, pods, timing, NullLogger<RedisLiveLocks>.Instance);
        _created.Add(locks);
        return locks;
    }
}
