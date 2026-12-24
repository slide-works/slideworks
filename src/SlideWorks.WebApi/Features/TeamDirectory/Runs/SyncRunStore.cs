using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// The DirectorySyncRuns rows. A run is started and finished under one named lock, and finished only while it is Running,
// so of its report, its exit, its timeout and a later instance that finds it abandoned, exactly one writes the result.
[RegisterPerRequest]
public class SyncRunStore(AppDbContext db, DirectorySettings settings, TimeProvider clock)
{
    private const string LOCK = "directory-sync";

    // How long past its timeout a Running row is left to the instance that started it.
    private static readonly TimeSpan ABANDONED_AFTER = TimeSpan.FromMinutes(1);

    // Finishes any abandoned run, then starts a scheduled one when it is due and none is running. Returns its id, or
    // null when there is nothing to run.
    public async Task<Guid?> StartDueAsync()
    {
        await using var transaction = await BeginLockedAsync();
        var now = clock.GetUtcNow();
        var cutoff = now - settings.SyncTimeout - ABANDONED_AFTER;
        var abandoned = await db.DirectorySyncRuns
            .Where(r => r.Result == DirectorySyncResult.Running && r.StartedAt < cutoff)
            .Select(r => r.Id)
            .ToListAsync();
        foreach (var id in abandoned)
        {
            await WriteAsync(id, SyncOutcome.Failed(SyncMessages.SERVER_STOPPED), now);
        }
        var run = await DueAsync(now) ? Add(now, scheduled: true, DirectorySyncResult.Running) : null;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return run?.Id;
    }

    // False when the run had already finished, or there is none with this id.
    public async Task<bool> FinishAsync(Guid id, SyncOutcome outcome)
    {
        await using var transaction = await BeginLockedAsync();
        var written = await WriteAsync(id, outcome, clock.GetUtcNow());
        await transaction.CommitAsync();
        return written;
    }

    // A run SlideWorks didn't start: by hand, or by another scheduler.
    public async Task AddFinishedAsync(SyncOutcome outcome)
    {
        var now = clock.GetUtcNow();
        var run = Add(now, scheduled: false, outcome.Result);
        run.FinishedAt = now;
        run.Message = outcome.Message;
        run.GroupsAdded = outcome.GroupsAdded;
        run.GroupsRenamed = outcome.GroupsRenamed;
        run.GroupsDeleted = outcome.GroupsDeleted;
        run.MembersAdded = outcome.MembersAdded;
        run.MembersRemoved = outcome.MembersRemoved;
        await db.SaveChangesAsync();
    }

    private async Task<bool> DueAsync(DateTimeOffset now)
    {
        if (settings.SyncCommand is null || await db.DirectorySyncRuns.AnyAsync(r => r.Result == DirectorySyncResult.Running))
        {
            return false;
        }
        var newest = await db.DirectorySyncRuns
            .Where(r => r.Scheduled)
            .OrderByDescending(r => r.StartedAt)
            .Select(r => (DateTimeOffset?)r.StartedAt)
            .FirstOrDefaultAsync();
        return SyncDue.IsDue(now, settings.Schedule, newest);
    }

    private DirectorySyncRun Add(DateTimeOffset now, bool scheduled, DirectorySyncResult result)
    {
        var run = new DirectorySyncRun { Id = Guid.NewGuid(), StartedAt = now, Scheduled = scheduled, Result = result };
        db.DirectorySyncRuns.Add(run);
        return run;
    }

    private async Task<bool> WriteAsync(Guid id, SyncOutcome outcome, DateTimeOffset now)
        => await db.DirectorySyncRuns
            .Where(r => r.Id == id && r.Result == DirectorySyncResult.Running)
            .ExecuteUpdateAsync(set => set
                .SetProperty(r => r.Result, outcome.Result)
                .SetProperty(r => r.FinishedAt, now)
                .SetProperty(r => r.Message, outcome.Message)
                .SetProperty(r => r.GroupsAdded, outcome.GroupsAdded)
                .SetProperty(r => r.GroupsRenamed, outcome.GroupsRenamed)
                .SetProperty(r => r.GroupsDeleted, outcome.GroupsDeleted)
                .SetProperty(r => r.MembersAdded, outcome.MembersAdded)
                .SetProperty(r => r.MembersRemoved, outcome.MembersRemoved)) == 1;

    private async Task<IDbContextTransaction> BeginLockedAsync()
    {
        var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(LOCK);
        return transaction;
    }
}
