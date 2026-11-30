using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.LiveState;

// A Redis that does not answer reaches callers as LiveUnavailableException, never a Redis exception (C5, D19). Needs no
// server: the connection points at a port nothing listens on.
[TestFixture]
public class LiveUnavailableTests
{
    private RedisHost _host = null!;

    [OneTimeSetUp]
    public void ConnectToNothing() => _host = new RedisHost("127.0.0.1:1,connectTimeout=300,syncTimeout=300,asyncTimeout=300,channelPrefix=slideworks-test-down");

    [OneTimeTearDown]
    public async Task Disconnect() => await _host.DisposeAsync();

    [Test]
    public async Task Store_WhenRedisIsUnreachable_ShouldThrowLiveUnavailable()
    {
        var store = new RedisLiveStore(_host.Calls);

        await Should.ThrowAsync<LiveUnavailableException>(() => store.GetAsync<string>("test:key"));
        await Should.ThrowAsync<LiveUnavailableException>(() => store.SetAsync("test:key", "v", TimeSpan.FromMinutes(1)));
        await Should.ThrowAsync<LiveUnavailableException>(() => store.HashDrainAsync("test:hash"));
    }

    [Test]
    public async Task Seq_WhenRedisIsUnreachable_ShouldThrowLiveUnavailable()
    {
        var seq = new RedisLiveSeq(_host.Calls, TimeProvider.System);

        await Should.ThrowAsync<LiveUnavailableException>(() => seq.NextAsync("poll"));
    }

    [Test]
    public async Task Locks_WhenRedisIsUnreachable_ShouldThrowLiveUnavailable()
    {
        var pods = new InMemoryLivePods();
        var locks = new RedisLiveLocks(_host.Calls, pods, LiveLockTiming.Default, NullLogger<RedisLiveLocks>.Instance);

        await Should.ThrowAsync<LiveUnavailableException>(() => locks.AcquireAsync("test:lock"));
    }

    [Test]
    public async Task Pods_WhenRedisIsUnreachable_ShouldThrowLiveUnavailable()
    {
        var pods = new RedisLivePods(_host.Calls, LivePodsTiming.Default, NullLogger<RedisLivePods>.Instance);

        await Should.ThrowAsync<LiveUnavailableException>(() => pods.AliveAsync([pods.Id]));
    }

    [Test]
    public async Task Signals_WhenRedisIsUnreachable_ShouldThrowLiveUnavailable()
    {
        var signals = new RedisPodSignals(_host.Calls, new InMemoryLivePods(), new PodSignalHandlers(NullLogger<PodSignalHandlers>.Instance), NullLogger<RedisPodSignals>.Instance);

        var ran = 0;
        using var subscription = signals.Subscribe<Ping>(_ =>
        {
            Interlocked.Increment(ref ran);
            return Task.CompletedTask;
        });

        await Should.ThrowAsync<LiveUnavailableException>(() => signals.PublishAsync(new Ping()));

        ran.ShouldBe(0, "a failed publish applies nothing, not even locally");
    }

    private sealed record Ping(int Order = 0);
}
