namespace SlideWorks.WebApi.Features.Backups;

// POST /api/admin/backups/test, and inside a save.
public sealed record BackupDestinationInput(string Provider, BackupS3Input? S3, BackupFolderInput? Folder);
