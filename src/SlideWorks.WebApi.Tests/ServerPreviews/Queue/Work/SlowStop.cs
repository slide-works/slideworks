using Microsoft.Extensions.Hosting;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// A service that keeps the host's StopAsync waiting until Release, as the web server does while it drains.
public sealed class SlowStop : IHostedService
{
    private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public void Release() => _release.TrySetResult();

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public Task StopAsync(CancellationToken cancellationToken) => _release.Task;
}
