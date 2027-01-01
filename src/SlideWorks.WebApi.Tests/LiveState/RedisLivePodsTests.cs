using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveState;

[TestFixture]
[NeedsRedis]
public class RedisLivePodsTests : LivePodsContract
{
    private static readonly LivePodsTiming SHORT = new(TimeSpan.FromMilliseconds(400), TimeSpan.FromMilliseconds(100));

    private readonly RedisHost _host = new();
    private RedisLivePods _pods = null!;

    protected override ILivePods Pods => _pods;

    [OneTimeSetUp]
    public async Task StartThisPod() => _pods = await StartedPodAsync();

    [Test]
    public async Task Alive_WhenHeartbeatLapses_ShouldDropThePod()
    {
        var staying = await StartedPodAsync();
        var leaving = await StartedPodAsync();
        (await staying.AliveAsync([staying.Id, leaving.Id])).ShouldBe([staying.Id, leaving.Id], ignoreOrder: true);

        await leaving.StopAsync(CancellationToken.None);

        await Eventually.HoldsAsync(async () => (await staying.AliveAsync([staying.Id, leaving.Id])).SetEquals([staying.Id]), "the stopped pod should lapse");
    }

    // As when a host is disposed while it is still stopping. Many pods, because two calls only now and then overlap.
    [Test]
    public async Task Stop_WhenCalledTwiceAtOnce_ShouldStopOnce()
    {
        var pods = await Task.WhenAll(Enumerable.Range(0, 500).Select(_ => StartedPodAsync()));

        foreach (var pod in pods)
        {
            using var together = new Barrier(2);
            Task StopTogether() => Task.Run(() =>
            {
                together.SignalAndWait();
                return pod.StopAsync(CancellationToken.None);
            });
            await Should.NotThrowAsync(() => Task.WhenAll(StopTogether(), StopTogether()));
        }
    }

    [OneTimeTearDown]
    public async Task DisposeHost()
    {
        await _pods.StopAsync(CancellationToken.None);
        await _host.DisposeAsync();
    }

    private async Task<RedisLivePods> StartedPodAsync()
    {
        var pod = new RedisLivePods(_host.Calls, SHORT, NullLogger<RedisLivePods>.Instance);
        await pod.StartAsync(CancellationToken.None);
        return pod;
    }
}
