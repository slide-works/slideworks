namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// The listener starts and stops when DirectoryListener says so. The default lifetime would have it handle the process's
// signals and announce its own start beside the app's.
public sealed class ListenerLifetime : IHostLifetime
{
    public Task WaitForStartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
