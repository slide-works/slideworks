using System.Globalization;
using Agoda.IoC.Core;
using Amazon;
using Microsoft.EntityFrameworkCore;
using ShipLean.Backups;
using ShipLean.Backups.Rules;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Backups;

// Builds what an admin sees of the backups. It works the same for a person and for their agent.
[RegisterPerRequest]
public class AdminBackupViews(
    IBackupSettings settings, IBackupRunStore runs, IBackupLock backupLock, IBackupCron cron, IBackupFilesPlace files,
    IDisplayDates dates, AppDbContext db, TimeProvider clock)
{
    private const string DEFAULT_CRON = "0 2 * * *";

    private const int RUNS_SHOWN = 20;

    private const int NEXT_SHOWN = 3;

    public async Task<AdminBackupsView> BuildAsync(CancellationToken cancellationToken)
    {
        var saved = await settings.ReadAsync(cancellationToken);
        var (recent, lockHeld) = await RecentRunsAsync(cancellationToken);
        var lastSuccess = await runs.LastSuccessAsync(cancellationToken);
        var names = await NamesAsync(recent, cancellationToken);
        var state = State(saved, recent, lockHeld, lastSuccess);
        return new AdminBackupsView(
            state,
            Detail(state, saved, recent, names, lastSuccess),
            state is not (BackupPageState.NotSetUp or BackupPageState.Locked or BackupPageState.Running),
            BackupStatusWords.Files(files.Place),
            saved is null ? null : Settings(saved),
            Schedule(saved?.Cron ?? DEFAULT_CRON),
            Regions(),
            [.. recent.Select((run, index) => Row(run, names, running: index == 0 && lockHeld))]);
    }

    public BackupScheduleView Schedule(string? expression)
    {
        var trimmed = expression?.Trim() ?? string.Empty;
        var now = clock.GetUtcNow();
        var preview = cron.Preview(trimmed, now, NEXT_SHOWN);
        return preview.Valid
            ? new BackupScheduleView(
                trimmed, null, preview.Description, [.. preview.NextRuns.Select(at => BackupStatusWords.Next(dates, at, now))])
            : new BackupScheduleView(trimmed, preview.Error, null, []);
    }

    // The lock is asked for only when the newest run reads as running. A run writes its result before it lets go of the
    // lock, so one that finished between the two reads is read again rather than taken for dead. A newer run may have
    // started by then, and the lock is asked about that one.
    private async Task<(IReadOnlyList<BackupRun> Recent, bool LockHeld)> RecentRunsAsync(CancellationToken cancellationToken)
    {
        var recent = await runs.RecentAsync(RUNS_SHOWN, cancellationToken);
        while (recent is [{ State: BackupRunState.Running } newest, ..])
        {
            if (await backupLock.IsHeldAsync(cancellationToken))
            {
                return (recent, true);
            }

            recent = await runs.RecentAsync(RUNS_SHOWN, cancellationToken);
            if (recent is [var latest, ..] && latest.Id == newest.Id)
            {
                break;
            }
        }

        return (recent, false);
    }

    private BackupPageState State(SavedBackupSettings? saved, IReadOnlyList<BackupRun> recent, bool lockHeld, BackupRun? lastSuccess)
    {
        var health = BackupHealthRule.Compute(
            saved is null ? null : new BackupScheduleState(saved.Enabled, saved.Cron, saved.UpdatedAt),
            recent, lockHeld, lastSuccess, cron, clock.GetUtcNow());
        if (saved is { SecretsReadable: false } && health != BackupHealth.Running)
        {
            return BackupPageState.Locked;
        }

        return health switch
        {
            BackupHealth.NotConfigured => BackupPageState.NotSetUp,
            BackupHealth.Running => BackupPageState.Running,
            BackupHealth.Failing => BackupPageState.Failing,
            BackupHealth.Overdue => BackupPageState.Overdue,
            BackupHealth.NeverRun => BackupPageState.NeverRun,
            BackupHealth.Ok => BackupPageState.Ok,
            // This app starts runs in its own process, so none ever waits for a worker.
            _ => throw new InvalidOperationException($"Backups run in this process, so their health is never {health}."),
        };
    }

    private string Detail(
        BackupPageState state, SavedBackupSettings? saved, IReadOnlyList<BackupRun> recent,
        IReadOnlyDictionary<string, string> names, BackupRun? lastSuccess)
    {
        var now = clock.GetUtcNow();
        return state switch
        {
            BackupPageState.NotSetUp => BackupStatusWords.NotSetUp(),
            BackupPageState.Locked => BackupStatusWords.Locked(saved!.HasSecretKey),
            BackupPageState.Running => BackupStatusWords.Running(dates, recent[0].StartedAt, By(recent[0], names)),
            // A run that is still Running here has lost its process.
            BackupPageState.Failing => BackupStatusWords.Failing(
                dates, recent[0].State == BackupRunState.Running ? BackupStatusWords.STOPPED : recent[0].Error!, lastSuccess?.StartedAt),
            BackupPageState.Overdue => BackupStatusWords.Overdue(dates, lastSuccess?.StartedAt),
            BackupPageState.NeverRun => BackupStatusWords.NeverRun(dates, saved!.Enabled, cron.Next(saved.Cron, now), now),
            BackupPageState.Ok => BackupStatusWords.Ok(
                dates, saved!.Enabled, lastSuccess!.StartedAt, lastSuccess.FilesMissing ?? 0, cron.Next(saved.Cron, now), now),
            _ => throw new ArgumentOutOfRangeException(nameof(state), state, null),
        };
    }

    private BackupSettingsView Settings(SavedBackupSettings saved)
    {
        var s3 = saved.Destination.S3;
        var destination = new BackupDestinationView(
            saved.Destination.Provider,
            s3 is null
                ? null
                : new BackupS3View(
                    s3.Region, s3.EndpointUrl, s3.Bucket, s3.Prefix, s3.ForcePathStyle, s3.AccessKeyId, saved.HasSecretKey),
            saved.Destination.Folder is { } folder ? new BackupFolderView(folder.Path) : null);
        return new BackupSettingsView(
            saved.Enabled, destination, saved.KeepCount,
            new BackupPassphraseView(saved.PassphraseGeneration, BackupStatusWords.Ago(dates, saved.PassphraseSetAt)),
            BackupStatusWords.Ago(dates, saved.UpdatedAt));
    }

    private static IReadOnlyList<BackupRegionView> Regions() =>
    [
        .. RegionEndpoint.EnumerableAllRegions
            .OrderBy(region => region.DisplayName, StringComparer.Ordinal)
            .Select(region => new BackupRegionView(region.SystemName, region.DisplayName)),
    ];

    // Those who started a run and are still here, by the id the run holds.
    private async Task<IReadOnlyDictionary<string, string>> NamesAsync(
        IReadOnlyList<BackupRun> recent, CancellationToken cancellationToken)
    {
        var ids = recent.Where(r => r.RequestedBy is not null).Select(r => Guid.Parse(r.RequestedBy!)).Distinct().ToList();
        if (ids.Count == 0)
        {
            return new Dictionary<string, string>();
        }

        var people = await db.Users.AsNoTracking()
            .Where(u => ids.Contains(u.Id) && u.Access != UserAccess.Rejected)
            .Select(u => new { u.Id, u.Name })
            .ToListAsync(cancellationToken);
        return people.ToDictionary(u => u.Id.ToString(), u => u.Name);
    }

    private static string? By(BackupRun run, IReadOnlyDictionary<string, string> names) =>
        run.RequestedBy is { } id ? names.GetValueOrDefault(id) : null;

    // running: this run reads as running and holds the lock. Any other Running row has lost its process.
    private BackupRunView Row(BackupRun run, IReadOnlyDictionary<string, string> names, bool running)
    {
        var result = run.State switch
        {
            BackupRunState.Succeeded => BackupRunResult.Done,
            BackupRunState.Running when running => BackupRunResult.Running,
            _ => BackupRunResult.Failed,
        };
        return new BackupRunView(
            dates.Ago(run.StartedAt),
            run.Trigger == BackupTriggerKind.Scheduled,
            By(run, names),
            result,
            run.FinishedAt is { } finished ? BackupStatusWords.Took(finished - run.StartedAt) : null,
            result != BackupRunResult.Running && run.DatabaseBytes is { } bytes ? BackupSize.Of(bytes) : null,
            FileCount(run),
            run.PassphraseGeneration,
            run.PrunedAt is not null,
            run.State == BackupRunState.Running && !running ? BackupStatusWords.STOPPED : run.Error);
    }

    // The package counts 0 files also where it copies none.
    private string? FileCount(BackupRun run)
    {
        var missing = run.FilesMissing ?? 0;
        if (run.FilesCopied is not { } copied || (copied == 0 && missing == 0 && files.Place != BackupFilesPlace.Archive))
        {
            return null;
        }

        var count = copied.ToString(CultureInfo.InvariantCulture);
        return missing == 0 ? count : string.Create(CultureInfo.InvariantCulture, $"{count}, {missing} missing");
    }
}
