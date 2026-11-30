using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
[NeedsRedis]
public class RedisPodSignalsTests : PodSignalsContract
{
    private readonly RedisHost _host = new();
    private readonly List<RedisHost> _others = [];
    private RedisPodSignals _signals = null!;

    protected override IPodSignals Signals => _signals;

    [OneTimeSetUp]
    public async Task StartThisPod() => _signals = await StartAsync(_host);

    [Test]
    public void Channel_WhenNamed_ShouldStartWithTheChannelPrefixAndLive()
    {
        _signals.ChannelName.ShouldStartWith($"{_host.Prefix}:live:");
    }

    // The publishing pod delivers locally and ignores the echo; a second pod's signal sent after it proves the echo, which
    // is ahead of it on the channel, has been seen by the time that one arrives.
    [Test]
    public async Task Publish_WhenThePodHearsItsOwnEcho_ShouldRunTheHandlerOnce()
    {
        var other = new RedisHost(_host.ConnectionString);
        _others.Add(other);
        var otherPod = await StartAsync(other);
        var seen = new List<string>();
        var sentinel = new TaskCompletionSource();
        using var greeting = Signals.Subscribe<Greeting>(signal =>
        {
            seen.Add(signal.Text);
            return Task.CompletedTask;
        });
        using var marker = Signals.Subscribe<Marker>(_ =>
        {
            sentinel.SetResult();
            return Task.CompletedTask;
        });

        await Signals.PublishAsync(new Greeting("mine"));
        await otherPod.PublishAsync(new Marker());
        await sentinel.Task.BoundedAsync();

        seen.ShouldBe(["mine"]);
    }

    [Test]
    public async Task Publish_WhenAnotherPodPublishes_ShouldRunTheHandlerHere()
    {
        var other = new RedisHost(_host.ConnectionString);
        _others.Add(other);
        var otherPod = await StartAsync(other);
        var heard = new TaskCompletionSource<string>();
        using var subscription = Signals.Subscribe<Greeting>(signal =>
        {
            heard.SetResult(signal.Text);
            return Task.CompletedTask;
        });

        await otherPod.PublishAsync(new Greeting("from the other pod"));

        (await heard.Task.BoundedAsync()).ShouldBe("from the other pod");
    }

    [OneTimeTearDown]
    public async Task DisposeHosts()
    {
        foreach (var other in _others)
        {
            await other.DisposeAsync();
        }
        await _host.DisposeAsync();
    }

    private static async Task<RedisPodSignals> StartAsync(RedisHost host)
    {
        var pods = new InMemoryLivePods();
        var signals = new RedisPodSignals(host.Calls, pods, new PodSignalHandlers(NullLogger<PodSignalHandlers>.Instance), NullLogger<RedisPodSignals>.Instance);
        await signals.StartAsync(CancellationToken.None);
        return signals;
    }

    public sealed record Marker(int Order = 0);
}
