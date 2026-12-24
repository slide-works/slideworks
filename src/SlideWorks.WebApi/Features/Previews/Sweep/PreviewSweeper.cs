using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Features.Previews.Sweep;

// Really deletes what has expired (C2), at start and then every Interval:
//  - previews past ExpiresAt, with their slides, uploaded files and blobs,
//  - picture drafts past ExpiresAt, used or not. A deck that used one has its own copy under its own key,
//  - drawing rows more than DEADLINE_GRACE past their deadline, with their result and a font's bytes.
// It runs on any Postgres server, with server previews off too, so turning them off leaves nothing behind. On SQLite the
// tables don't exist and it does nothing.
//
// Each row goes in a transaction of its own that locks it (SKIP LOCKED, so two nodes don't wait for each other) and
// checks under the lock that it is still expired: OpenAsync reopens an expired preview under the same id. The blobs go
// first; if one won't, the row stays for the next sweep. It logs counts and exception types only.
//
// The constructor reads no setting, so a malformed one can't stop the server here.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class PreviewSweeper(IConfiguration configuration, IServiceScopeFactory scopes, TimeProvider time, ILogger<PreviewSweeper> logger) : IHostedService, IDisposable
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    // By the database's clock, as a drawing row's deadline is.
    public static readonly TimeSpan DEADLINE_GRACE = TimeSpan.FromMinutes(10);

    private readonly SemaphoreSlim _sweeping = new(1, 1);
    private ITimer? _timer;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (!StorageSettings.UsesPostgres(configuration))
        {
            return;
        }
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

    // Runs on a timer, so nothing it throws may escape.
    public async Task SweepAsync(CancellationToken cancellationToken)
    {
        if (!StorageSettings.UsesPostgres(configuration))
        {
            return;
        }
        await _sweeping.WaitAsync(cancellationToken);
        try
        {
            var now = time.GetUtcNow();
            var previews = await SweepRowsAsync(
                db => db.Previews.Where(p => p.ExpiresAt <= now).Select(p => p.Id).ToListAsync(cancellationToken),
                (db, id) => LockPreviewAsync(db, id, now, cancellationToken),
                cancellationToken);
            var drafts = await SweepRowsAsync(
                db => db.PictureDrafts.Where(d => d.ExpiresAt <= now).Select(d => d.Id).ToListAsync(cancellationToken),
                (db, id) => LockDraftAsync(db, id, now, cancellationToken),
                cancellationToken);
            var drawings = await SweepRowsAsync(
                db => db.DrawJobs
                    .FromSql($"""SELECT * FROM "DrawJobs" WHERE "Deadline" < clock_timestamp() - {DEADLINE_GRACE}""")
                    .Select(j => j.Id).ToListAsync(cancellationToken),
                (db, id) => LockDrawingAsync(db, id, cancellationToken),
                cancellationToken);
            if (previews + drafts + drawings > 0)
            {
                logger.LogInformation(
                    "Swept {Previews} expired previews, {Drafts} expired picture drafts and {Drawings} old drawings",
                    previews, drafts, drawings);
            }
        }
        finally
        {
            _sweeping.Release();
        }
    }

    // How many rows were removed. Neither a row that fails nor a list that can't be read stops the rest.
    private async Task<int> SweepRowsAsync<TId>(
        Func<PostgresAppDbContext, Task<List<TId>>> listAsync,
        Func<PostgresAppDbContext, TId, Task<ExpiredRow?>> lockAsync,
        CancellationToken cancellationToken)
    {
        var removed = 0;
        var failures = new List<string>();
        try
        {
            await using var listing = scopes.CreateAsyncScope();
            foreach (var id in await listAsync(listing.ServiceProvider.GetRequiredService<PostgresAppDbContext>()))
            {
                try
                {
                    removed += await RemoveAsync(id, lockAsync, failures, cancellationToken) ? 1 : 0;
                }
                catch (Exception e) when (!Cancelled(e, cancellationToken))
                {
                    failures.Add(e.GetType().Name);
                }
            }
        }
        catch (Exception e) when (!Cancelled(e, cancellationToken))
        {
            failures.Add(e.GetType().Name);
        }
        if (failures.Count > 0)
        {
            // Only the types: a message can carry a key, a path or a bucket.
            logger.LogWarning(
                "Sweeping expired previews failed {Count} times with {ExceptionTypes}; the next sweep tries again",
                failures.Count, string.Join(", ", failures.Distinct()));
        }
        return removed;
    }

    private async Task<bool> RemoveAsync<TId>(
        TId id,
        Func<PostgresAppDbContext, TId, Task<ExpiredRow?>> lockAsync,
        List<string> failures,
        CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        var blobs = scope.ServiceProvider.GetRequiredService<IBlobStore>();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await lockAsync(db, id) is not { } row)
        {
            return false;
        }
        var gone = true;
        foreach (var key in row.BlobKeys)
        {
            try
            {
                // A key that holds nothing is not an error, so a blob an earlier sweep deleted does no harm.
                await blobs.DeleteAsync(key, cancellationToken);
            }
            catch (Exception e) when (!Cancelled(e, cancellationToken))
            {
                failures.Add(e.GetType().Name);
                gone = false;
            }
        }
        if (!gone)
        {
            return false;
        }
        await row.DeleteAsync();
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    // A store's timeout can surface as a cancellation while our token isn't cancelled; only ours stops the sweep.
    private static bool Cancelled(Exception e, CancellationToken cancellationToken)
        => e is OperationCanceledException && cancellationToken.IsCancellationRequested;

    // Null when the preview is gone, reopened, or held by another node or a request.
    private static async Task<ExpiredRow?> LockPreviewAsync(PostgresAppDbContext db, string id, DateTimeOffset now, CancellationToken ct)
    {
        var preview = await db.Previews
            .FromSql($"""SELECT * FROM "Previews" WHERE "Id" = {id} AND "ExpiresAt" <= {now} FOR UPDATE SKIP LOCKED""")
            .AsNoTracking().ToListAsync(ct);
        if (preview.Count == 0)
        {
            return null;
        }
        // Waits for a picture being written now, so its key is read here or its write finds no row.
        var slides = await db.PreviewSlides.FromSql($"""SELECT * FROM "PreviewSlides" WHERE "PreviewId" = {id} FOR UPDATE""")
            .AsNoTracking().ToListAsync(ct);
        var files = await db.PreviewFiles.Where(f => f.PreviewId == id).Select(f => f.BlobKey).ToListAsync(ct);
        // The slides and files go with the preview (cascade).
        return new ExpiredRow(
            [.. slides.Select(s => s.PictureKey).OfType<string>(), .. files],
            () => db.Previews.Where(p => p.Id == id).ExecuteDeleteAsync(ct));
    }

    private static async Task<ExpiredRow?> LockDraftAsync(PostgresAppDbContext db, string id, DateTimeOffset now, CancellationToken ct)
    {
        var drafts = await db.PictureDrafts
            .FromSql($"""SELECT * FROM "PictureDrafts" WHERE "Id" = {id} AND "ExpiresAt" <= {now} FOR UPDATE SKIP LOCKED""")
            .AsNoTracking().ToListAsync(ct);
        // Only the draft's own blob: a deck's copy is under the deck's key.
        return drafts.Count == 0
            ? null
            : new ExpiredRow([drafts[0].BlobKey], () => db.PictureDrafts.Where(d => d.Id == id).ExecuteDeleteAsync(ct));
    }

    // A deadline never moves, so a row the list named needs no second check.
    private static async Task<ExpiredRow?> LockDrawingAsync(PostgresAppDbContext db, long id, CancellationToken ct)
    {
        var jobs = await db.DrawJobs.FromSql($"""SELECT * FROM "DrawJobs" WHERE "Id" = {id} FOR UPDATE SKIP LOCKED""")
            .AsNoTracking().ToListAsync(ct);
        if (jobs.Count == 0)
        {
            return null;
        }
        var keys = new List<string>();
        if (jobs[0].ResultKey is { } result)
        {
            keys.Add(result);
        }
        if (FontKey(jobs[0].WorkJson) is { } font)
        {
            keys.Add(font);
        }
        return new ExpiredRow(keys, () => db.DrawJobs.Where(j => j.Id == id).ExecuteDeleteAsync(ct));
    }

    // The font a FontWork row measures. Work this build can't read, such as a kind a newer build added before a rollback,
    // has no font it knows of, and the row is still swept with its result.
    private static string? FontKey(string workJson)
    {
        try
        {
            return (JsonSerializer.Deserialize<DrawWork>(workJson) as FontWork)?.BlobKey;
        }
        catch (Exception e) when (e is JsonException or NotSupportedException)
        {
            return null;
        }
    }
}
