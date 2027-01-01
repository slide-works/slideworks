namespace SlideWorks.WebApi.Features.Backups.Mcp;

// What both backup tools answer. The shapes inside are the admin page's; the destination is words, with no key in them.
public sealed record BackupStatusResult(
    BackupPageState State,
    string Detail,
    BackupFilesView Files,
    string? Destination,
    BackupScheduleView Schedule,
    IReadOnlyList<BackupRunView> Runs)
{
    private const int RUNS_SHOWN = 5;

    public static BackupStatusResult From(AdminBackupsView view) => new(
        view.State,
        view.Detail,
        view.Files,
        view.Settings is { } settings ? Words(settings.Destination) : null,
        view.Schedule,
        [.. view.Runs.Take(RUNS_SHOWN)]);

    private static string Words(BackupDestinationView destination)
    {
        if (destination.S3 is not { } s3)
        {
            return $"Folder {destination.Folder!.Path}";
        }

        return s3.Prefix.Length == 0 ? $"S3 bucket {s3.Bucket}" : $"S3 bucket {s3.Bucket}, prefix {s3.Prefix}";
    }
}
