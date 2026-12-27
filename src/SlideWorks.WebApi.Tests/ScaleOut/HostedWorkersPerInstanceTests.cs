using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Two hosts in one process, as TwoInstances starts them: each host's hosted service must be that host's own worker, never
// the other host's. Otherwise one host disposes the worker the other still has to stop.
[TestFixture]
[CancelAfter(120000)]
public class HostedWorkersPerInstanceTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));

    [Test]
    public async Task HostedServices_WhenTwoHostsShareAProcess_ShouldBeEachHostsOwnShareEmailWorker()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);

        var onA = HostedOf<ShareEmailWorker>(pods.A.Services);
        var onB = HostedOf<ShareEmailWorker>(pods.B.Services);

        onA.ShouldBeSameAs(pods.A.Services.GetRequiredService<ShareEmailWorker>());
        onB.ShouldBeSameAs(pods.B.Services.GetRequiredService<ShareEmailWorker>());
        onA.ShouldNotBeSameAs(onB);
    }

    [Test]
    public async Task HostedServices_WhenTwoHostsShareAProcess_ShouldBeEachHostsOwnModelHealthPoller()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);

        var onA = HostedOf<ModelHealthPoller>(pods.A.Services);
        var onB = HostedOf<ModelHealthPoller>(pods.B.Services);

        onA.ShouldBeSameAs(pods.A.Services.GetRequiredService<ModelHealthPoller>());
        onA.ShouldBeSameAs(pods.A.Services.GetRequiredService<IModelHealth>());
        onB.ShouldBeSameAs(pods.B.Services.GetRequiredService<ModelHealthPoller>());
        onB.ShouldBeSameAs(pods.B.Services.GetRequiredService<IModelHealth>());
        onA.ShouldNotBeSameAs(onB);
    }

    [Test]
    public async Task ShareEmailWorker_WhenDisposedBeforeStopAndStoppedTwice_ShouldNotThrow()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var worker = pods.A.Services.GetRequiredService<ShareEmailWorker>();

        worker.Dispose();
        await worker.StopAsync(CancellationToken.None);
        await worker.StopAsync(CancellationToken.None);
        worker.Dispose();

        worker.ShouldNotBeNull();
    }

    [Test]
    public async Task ModelHealthPoller_WhenDisposedBeforeStopAndStoppedTwice_ShouldNotThrow()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var poller = pods.A.Services.GetRequiredService<ModelHealthPoller>();

        poller.Dispose();
        await poller.StopAsync(CancellationToken.None);
        await poller.StopAsync(CancellationToken.None);
        poller.Dispose();

        poller.ShouldNotBeNull();
    }

    [Test]
    public async Task QuizArrivals_WhenDisposedBeforeStopAndStoppedTwice_ShouldNotThrow()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var arrivals = pods.A.Services.GetRequiredService<QuizArrivals>();

        arrivals.Dispose();
        await arrivals.StopAsync(CancellationToken.None);
        await arrivals.StopAsync(CancellationToken.None);
        arrivals.Dispose();

        arrivals.ShouldNotBeNull();
    }

    private static T HostedOf<T>(IServiceProvider services) => services.GetServices<IHostedService>().OfType<T>().Single();
}
