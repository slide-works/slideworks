namespace SlideWorks.WebApi.Features.Backups;

// A schedule in words, also the answer to POST /api/admin/backups/schedule. A bad one has an Error, no Text and no Next.
public sealed record BackupScheduleView(string Cron, string? Error, string? Text, IReadOnlyList<string> Next);
