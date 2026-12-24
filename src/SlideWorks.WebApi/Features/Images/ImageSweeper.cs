using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Images;

// Cleans up what an upload leaves behind when it never finishes. Once at start and then every Interval, on the injected
// TimeProvider's timer, it removes
//  - files in images/.uploads that no request is writing (ImageStore.IsWriting) and that were last written more than Grace
//    ago: a request that died mid-body, or a server that stopped while one was out, and
//  - image rows whose upload expired more than Grace ago and never completed (UploadedAt null), with their file if one
//    is there. Such a row has no content and can't be on a slide (a slide takes only a completed image), and the upload
//    URL it carried has answered 404 since it expired, so nothing can finish it. The grace keeps a row an upload took
//    its token from just before it expired.
// A completed image is never touched. It logs counts only, never a path.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class ImageSweeper(ImageStore store, IBlobStore blobs, IServiceScopeFactory scopes, TimeProvider time, ILogger<ImageSweeper> logger) : IHostedService, IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromHours(1);
    public static readonly TimeSpan Grace = TimeSpan.FromHours(1);

    private readonly SemaphoreSlim _sweeping = new(1, 1);
    private ITimer? _timer;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await SweepAsync(cancellationToken);
        _timer = time.CreateTimer(state => Tick(), null, Interval, Timeout.InfiniteTimeSpan);
    }

    // Each tick sets the next one, so a clock that jumps ahead gets one sweep, not one for every interval it skipped.
    private void Tick()
    {
        _timer?.Change(Interval, Timeout.InfiniteTimeSpan);
        _ = SweepAsync(CancellationToken.None);
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _timer?.Dispose();
        _timer = null;
        return Task.CompletedTask;
    }

    public void Dispose()
    {
        _timer?.Dispose();
        _sweeping.Dispose();
    }

    // Runs on a timer, so nothing it throws may escape: a failed sweep is logged and the next one tries again.
    public async Task SweepAsync(CancellationToken cancellationToken)
    {
        await _sweeping.WaitAsync(cancellationToken);
        try
        {
            var cutoff = time.GetUtcNow() - Grace;
            var files = SweepFiles(cutoff);
            var rows = await SweepRowsAsync(cutoff, cancellationToken);
            if (files + rows > 0)
            {
                logger.LogInformation("Swept {Files} stray upload files and {Rows} expired image uploads", files, rows);
            }
        }
        catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
        {
            LogFailure(e.GetType().Name);
        }
        finally
        {
            _sweeping.Release();
        }
    }

    // Only the exception's type is logged: its message and stack can carry a path.
    private void LogFailure(string exceptionType)
        => logger.LogError("Sweeping stray image uploads failed with {ExceptionType}; the next sweep tries again", exceptionType);

    private int SweepFiles(DateTimeOffset cutoff)
    {
        var folder = store.TempFolderPath();
        if (!Directory.Exists(folder))
        {
            return 0;
        }
        var removed = 0;
        var kept = 0;
        foreach (var path in Directory.EnumerateFiles(folder))
        {
            if (store.IsWriting(Path.GetFileName(path)) || File.GetLastWriteTimeUtc(path) >= cutoff)
            {
                continue;
            }
            try
            {
                File.Delete(path);
                removed++;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                // Still open, or not ours to delete: one file never stops the sweep, and the next sweep looks again.
                kept++;
            }
        }
        if (kept > 0)
        {
            logger.LogWarning("Kept {Files} stray upload files that could not be deleted; the next sweep tries again", kept);
        }
        return removed;
    }

    private async Task<int> SweepRowsAsync(DateTimeOffset cutoff, CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var expired = await db.DeckImages.AsNoTracking()
            .Where(i => i.UploadedAt == null && i.UploadExpiresAt < cutoff)
            .OrderBy(i => i.UploadExpiresAt)
            .Select(i => new { i.Id, i.DeckId })
            .ToListAsync(cancellationToken);
        var removed = 0;
        var kept = 0;
        foreach (var image in expired)
        {
            // An upload on this pod that took its token before expiry may still be coming in; it ends the row itself. One on
            // another pod is not in this pod's registry, so the row is judged by its database times alone.
            if (store.IsUploading(image.Id))
            {
                continue;
            }
            // Completion of an image (ImageUploads.StoreAsync) and this removal take turns on the deck's write lock (C6,
            // deck:<deck id>), so no pod can finish the image between the check below and the row's removal. Under the
            // lock the row is judged again, and if it is still unfinished and past its grace it is deleted by id: that
            // is safe only because of the lock.
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.LockAsync($"deck:{image.DeckId}", cancellationToken);
            if (!await db.DeckImages.AnyAsync(i => i.Id == image.Id && i.UploadedAt == null && i.UploadExpiresAt < cutoff, cancellationToken))
            {
                continue;
            }
            // The file goes first and the row only after the file is gone, so a failed delete keeps the row and the next sweep
            // tries again; the row is never gone while its file is still there. A key that holds nothing is not an error.
            string? failure = null;
            try
            {
                await blobs.DeleteAsync(ImageStore.KeyFor(image.DeckId, image.Id), cancellationToken);
            }
            catch (Exception e) when (e is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
            {
                // Whatever the store throws (a folder, Postgres or S3), one row never stops the sweep. That includes a store
                // timeout, which S3 surfaces as TaskCanceledException while our token is not cancelled; only a cancelled
                // token stops the sweep. Only the type is logged:
                // the message can carry a path or a bucket.
                failure = e.GetType().Name;
            }
            if (failure is not null)
            {
                logger.LogWarning("Deleting the file of an expired image upload failed with {ExceptionType}", failure);
                kept++;
                continue;
            }
            await db.DeckImages.Where(i => i.Id == image.Id).ExecuteDeleteAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            removed++;
        }
        if (kept > 0)
        {
            logger.LogWarning("Kept {Rows} expired image upload rows whose file could not be deleted; the next sweep tries again", kept);
        }
        return removed;
    }
}
