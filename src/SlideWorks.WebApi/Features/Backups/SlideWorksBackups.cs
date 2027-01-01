using ShipLean.Backups;

namespace SlideWorks.WebApi.Features.Backups;

// The names this app gives the backup package.
public static class SlideWorksBackups
{
    public static readonly BackupsOptions Options = new("slideworks", "SlideWorks", "SLIDEWORKS_BACKUP_") { FilesName = "uploaded files" };

    // Used by the file source and by the restore commands.
    public const FileCopyMode FilesMode = FileCopyMode.InRunArchive;
}
