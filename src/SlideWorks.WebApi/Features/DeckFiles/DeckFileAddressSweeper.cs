using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.DeckFiles;

// Every INTERVAL, deletes the one-time file addresses that expired more than KEPT ago: the uploads and downloads given to
// agents (SW-569 C4) and the download links made for guests (C11). An expired address answers 404 whether or not its row is
// there, so nothing reads one again. Every instance sweeps; two at once delete the same rows, which is harmless.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class DeckFileAddressSweeper(IServiceScopeFactory scopes, TimeProvider time, ILogger<DeckFileAddressSweeper> logger) : IHostedService, IDisposable
{
    public static readonly TimeSpan INTERVAL = TimeSpan.FromHours(1);
    public static readonly TimeSpan KEPT = TimeSpan.FromDays(1);

    private readonly CancellationTokenSource _stopping = new();
    private Task _sweeping = Task.CompletedTask;
    private bool _disposed;

    public Task StartAsync(CancellationToken cancellationToken)
    {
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
                await DeleteExpiredAsync(stopping);
            }
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
            // The host is stopping.
        }
    }

    // A failed round is logged and the next one tries again.
    private async Task DeleteExpiredAsync(CancellationToken stopping)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var cutoff = time.GetUtcNow() - KEPT;
            var deleted = await db.DeckFileGuestLinks.Where(l => l.ExpiresAt < cutoff).ExecuteDeleteAsync(stopping)
                + await db.DeckFileUploads.Where(u => u.ExpiresAt < cutoff).ExecuteDeleteAsync(stopping)
                + await db.DeckFileDownloads.Where(d => d.ExpiresAt < cutoff).ExecuteDeleteAsync(stopping);
            if (deleted > 0)
            {
                logger.LogInformation("Deleted {Count} expired deck file addresses", deleted);
            }
        }
        catch (Exception e) when (e is not OperationCanceledException || !stopping.IsCancellationRequested)
        {
            logger.LogError(e, "Deleting expired deck file addresses failed; the next sweep tries again");
        }
    }
}
