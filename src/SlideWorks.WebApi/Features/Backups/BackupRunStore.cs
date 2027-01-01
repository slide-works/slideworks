using Microsoft.EntityFrameworkCore;
using ShipLean.Backups;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Backups;

// The run log. Every write is one insert or conditional updates, so a write that comes late does nothing once its row has
// moved on. A prune's updates are one transaction.
public sealed class BackupRunStore(IServiceScopeFactory scopes) : IBackupRunStore
{
    private const string PRUNE_LOCK = "backup-prune";

    public Task<IReadOnlyList<Guid>> RunningAsync(CancellationToken cancellationToken) =>
        WithDbAsync<IReadOnlyList<Guid>>(async db => await db.BackupRuns
            .Where(r => r.State == BackupRunState.Running)
            .Select(r => r.Id)
            .ToListAsync(cancellationToken));

    public Task<int> CloseAbandonedAsync(IReadOnlyList<Guid> ids, string error, DateTimeOffset now, CancellationToken cancellationToken) =>
        WithDbAsync(db => db.BackupRuns
            .Where(r => ids.Contains(r.Id) && r.State == BackupRunState.Running)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(r => r.State, BackupRunState.Failed)
                    .SetProperty(r => r.Error, error)
                    .SetProperty(r => r.FinishedAt, now.ToUniversalTime()),
                cancellationToken));

    public Task<BackupRefusal?> TryAddRunningAsync(BackupRun run, CancellationToken cancellationToken) =>
        WithDbAsync<BackupRefusal?>(async db =>
        {
            db.BackupRuns.Add(BackupRunRow.From(run));
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return null;
            }
            catch (DbUpdateException exception) when (db.IsUniqueViolation(exception, BackupRunRow.ONE_RUNNING)
                || db.IsUniqueViolation(exception, BackupRunRow.ONE_PER_OCCURRENCE))
            {
                var occurrence = run.ScheduledFor?.ToUniversalTime();
                return occurrence is not null && await db.BackupRuns.AnyAsync(r => r.ScheduledFor == occurrence, cancellationToken)
                    ? BackupRefusal.OccurrenceTaken
                    : BackupRefusal.Busy;
            }
        });

    public Task<bool> RecordDatabaseAsync(Guid id, string objectKey, long bytes, CancellationToken cancellationToken) =>
        WithDbAsync(async db => await StillRunning(db, id).ExecuteUpdateAsync(
            set => set
                .SetProperty(r => r.DatabaseObjectKey, objectKey)
                .SetProperty(r => r.DatabaseBytes, bytes),
            cancellationToken) == 1);

    public Task<bool> SucceedAsync(Guid id, BackupOutcome outcome, DateTimeOffset now, CancellationToken cancellationToken) =>
        WithDbAsync(async db => await StillRunning(db, id).ExecuteUpdateAsync(
            set => set
                .SetProperty(r => r.State, BackupRunState.Succeeded)
                .SetProperty(r => r.FinishedAt, now.ToUniversalTime())
                .SetProperty(r => r.FilesCopied, outcome.FilesCopied)
                .SetProperty(r => r.FilesBytes, outcome.FilesBytes)
                .SetProperty(r => r.FilesMissing, outcome.FilesMissing),
            cancellationToken) == 1);

    public Task<bool> FailAsync(Guid id, string error, DateTimeOffset now, CancellationToken cancellationToken) =>
        WithDbAsync(async db => await StillRunning(db, id).ExecuteUpdateAsync(
            set => set
                .SetProperty(r => r.State, BackupRunState.Failed)
                .SetProperty(r => r.Error, error)
                .SetProperty(r => r.FinishedAt, now.ToUniversalTime()),
            cancellationToken) == 1);

    public Task<IReadOnlyList<BackupRun>> ClaimPruneAsync(
        string destinationId, int keepCount, DateTimeOffset now, CancellationToken cancellationToken) =>
        WithDbAsync<IReadOnlyList<BackupRun>>(async db =>
        {
            // All or nothing: a row marked by a claim that then failed would never be claimed again, and its archive
            // would stay at the destination.
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.LockAsync(PRUNE_LOCK, cancellationToken);
            var stored = NewestFirst(db.BackupRuns
                .AsNoTracking()
                .Where(r => r.DestinationId == destinationId && r.DatabaseObjectKey != null && r.PrunedAt == null
                    && (r.State == BackupRunState.Succeeded || r.State == BackupRunState.Failed)));
            // The last backup known to be complete is never claimed.
            var lastComplete = await stored
                .Where(r => r.State == BackupRunState.Succeeded)
                .Select(r => (Guid?)r.Id)
                .FirstOrDefaultAsync(cancellationToken);
            var over = await stored.Skip(keepCount).ToListAsync(cancellationToken);
            var prunedAt = now.ToUniversalTime();
            var claimed = new List<BackupRun>();
            // One update per row, so of two prunes at once each row goes to one.
            foreach (var row in over.Where(r => r.Id != lastComplete))
            {
                var updated = await db.BackupRuns
                    .Where(r => r.Id == row.Id && r.PrunedAt == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(r => r.PrunedAt, prunedAt), cancellationToken);
                if (updated == 1)
                {
                    claimed.Add(row.ToRun() with { PrunedAt = prunedAt });
                }
            }

            await transaction.CommitAsync(cancellationToken);
            return claimed;
        });

    public Task<IReadOnlyList<BackupRun>> RecentAsync(int count, CancellationToken cancellationToken) =>
        WithDbAsync<IReadOnlyList<BackupRun>>(async db =>
        {
            var rows = await NewestFirst(db.BackupRuns.AsNoTracking().Where(r => r.State != BackupRunState.Skipped))
                .Take(count)
                .ToListAsync(cancellationToken);
            return rows.Select(r => r.ToRun()).ToList();
        });

    public Task<BackupRun?> LastSuccessAsync(CancellationToken cancellationToken) =>
        WithDbAsync(async db =>
        {
            var row = await NewestFirst(db.BackupRuns.AsNoTracking().Where(r => r.State == BackupRunState.Succeeded))
                .FirstOrDefaultAsync(cancellationToken);
            return row?.ToRun();
        });

    public Task<DateTimeOffset?> LatestOccurrenceAsync(CancellationToken cancellationToken) =>
        WithDbAsync(db => db.BackupRuns
            .Where(r => r.ScheduledFor != null)
            .OrderByDescending(r => r.ScheduledFor)
            .Select(r => r.ScheduledFor)
            .FirstOrDefaultAsync(cancellationToken));

    public Task RecordSkippedAsync(BackupRun skipped, CancellationToken cancellationToken) =>
        WithDbAsync(async db =>
        {
            db.BackupRuns.Add(BackupRunRow.From(skipped));
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return true;
            }
            catch (DbUpdateException exception) when (db.IsUniqueViolation(exception, BackupRunRow.ONE_PER_OCCURRENCE))
            {
                // The occurrence has its row already.
                return false;
            }
        });

    private static IQueryable<BackupRunRow> StillRunning(AppDbContext db, Guid id) =>
        db.BackupRuns.Where(r => r.Id == id && r.State == BackupRunState.Running);

    private static IOrderedQueryable<BackupRunRow> NewestFirst(IQueryable<BackupRunRow> runs) =>
        runs.OrderByDescending(r => r.StartedAt).ThenByDescending(r => r.Id);

    // The store is a singleton, so each call has a context of its own.
    private async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> use)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await use(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
