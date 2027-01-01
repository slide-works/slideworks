using ShipLean.Backups;

namespace SlideWorks.WebApi.Features.Backups;

// A backup run (table BackupRuns): the package's BackupRun, column for property. RequestedBy is the user's id as text, null
// for a scheduled run. Rows are never deleted.
public class BackupRunRow
{
    public const string ONE_RUNNING = "IX_BackupRuns_OneRunning";

    public const string ONE_QUEUED = "IX_BackupRuns_OneQueued";

    public const string ONE_PER_OCCURRENCE = "IX_BackupRuns_ScheduledFor";

    public Guid Id { get; set; }

    public BackupTriggerKind Trigger { get; set; }

    public BackupRunState State { get; set; }

    public DateTimeOffset? ScheduledFor { get; set; }

    public DateTimeOffset StartedAt { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    public string? RequestedBy { get; set; }

    public int PassphraseGeneration { get; set; }

    public string? DatabaseObjectKey { get; set; }

    public long? DatabaseBytes { get; set; }

    public int? FilesCopied { get; set; }

    public long? FilesBytes { get; set; }

    public int? FilesMissing { get; set; }

    public string? Error { get; set; }

    public DateTimeOffset? PrunedAt { get; set; }

    public string Host { get; set; } = "";

    public string? DestinationId { get; set; }

    // Times go in as UTC: Postgres takes no other offset.
    public static BackupRunRow From(BackupRun run) => new()
    {
        Id = run.Id,
        Trigger = run.Trigger,
        State = run.State,
        ScheduledFor = run.ScheduledFor?.ToUniversalTime(),
        StartedAt = run.StartedAt.ToUniversalTime(),
        FinishedAt = run.FinishedAt?.ToUniversalTime(),
        RequestedBy = run.RequestedBy,
        PassphraseGeneration = run.PassphraseGeneration,
        DatabaseObjectKey = run.DatabaseObjectKey,
        DatabaseBytes = run.DatabaseBytes,
        FilesCopied = run.FilesCopied,
        FilesBytes = run.FilesBytes,
        FilesMissing = run.FilesMissing,
        Error = run.Error,
        PrunedAt = run.PrunedAt?.ToUniversalTime(),
        Host = run.Host,
        DestinationId = run.DestinationId,
    };

    public BackupRun ToRun() => new(
        Id, Trigger, State, ScheduledFor, StartedAt, FinishedAt, RequestedBy, PassphraseGeneration, DatabaseObjectKey,
        DatabaseBytes, FilesCopied, FilesBytes, FilesMissing, Error, PrunedAt, Host, DestinationId);
}
