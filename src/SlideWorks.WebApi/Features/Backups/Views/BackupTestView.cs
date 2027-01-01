namespace SlideWorks.WebApi.Features.Backups;

// The answer of POST /api/admin/backups/test, also for a failed test.
public sealed record BackupTestView(bool Ok, string Message);
