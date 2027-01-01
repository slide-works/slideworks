namespace SlideWorks.WebApi.Features.Backups;

// POST /api/admin/backups/test, and inside a save. Every member of the input records may be null, so that a missing JSON
// value reaches the app's own refusal and not ASP.NET's.
public sealed record BackupDestinationInput(string? Provider, BackupS3Input? S3, BackupFolderInput? Folder);
