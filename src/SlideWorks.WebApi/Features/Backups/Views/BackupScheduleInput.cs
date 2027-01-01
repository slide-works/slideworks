namespace SlideWorks.WebApi.Features.Backups;

// POST /api/admin/backups/schedule.
public sealed record BackupScheduleInput(string? Cron);
