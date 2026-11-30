using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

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
