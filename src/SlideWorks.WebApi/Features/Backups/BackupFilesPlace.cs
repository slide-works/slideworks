namespace SlideWorks.WebApi.Features.Backups;

// Where the uploaded files are, as a backup sees it.
public enum BackupFilesPlace
{
    // A folder, or a Postgres database of their own: they are copied into the run's archive.
    Archive,

    // The app's own Postgres database: every dump has them.
    Database,

    // S3: they are never copied.
    S3,
}
