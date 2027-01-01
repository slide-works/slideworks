namespace SlideWorks.WebApi.Features.Backups;

// Whether the uploaded files are in the backups, and the sentence that says so.
public sealed record BackupFilesView(bool Included, string Note);
