namespace SlideWorks.WebApi.Features.Backups;

// Provider is "s3" or "folder", and only its block is set.
public sealed record BackupDestinationView(string Provider, BackupS3View? S3, BackupFolderView? Folder);
