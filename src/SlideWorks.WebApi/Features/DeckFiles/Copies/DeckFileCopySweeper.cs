using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.DeckFiles.Copies;

// At start, clears the copies of processes that have stopped; then every INTERVAL, the copies nobody has used (C12).
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class DeckFileCopySweeper(DeckFileCopies copies, TimeProvider time, ILogger<DeckFileCopySweeper> logger) : IHostedService, IDisposable
{
    public static readonly TimeSpan INTERVAL = TimeSpan.FromMinutes(5);

    private readonly CancellationTokenSource _stopping = new();
    private Task _sweeping = Task.CompletedTask;
    private bool _disposed;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        copies.ClearAbandoned();
        // The wait starts here, so a clock that moves as soon as the host is up is seen.
        _sweeping = SweepAsync(NextAsync(), _stopping.Token);
        return Task.CompletedTask;
    }

    // The host may ask again after it was disposed: a test host that is disposed twice does.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (_disposed)
        {
            return;
        }
        await _stopping.CancelAsync();
        await _sweeping;
    }

    public void Dispose()
    {
        _disposed = true;
        _stopping.Dispose();
    }

    private Task NextAsync() => Task.Delay(INTERVAL, time, _stopping.Token);

    private async Task SweepAsync(Task next, CancellationToken stopping)
    {
        try
        {
            while (!stopping.IsCancellationRequested)
            {
                await next;
                // Before the round, so a clock that moves during it isn't missed. A clock that jumps gets one sweep.
                next = NextAsync();
                var deleted = copies.Sweep();
                if (deleted > 0)
                {
                    logger.LogInformation("Deleted {Count} unused deck file copies", deleted);
                }
            }
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
            // The host is stopping.
        }
    }
}
