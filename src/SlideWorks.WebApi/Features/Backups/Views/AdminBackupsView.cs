namespace SlideWorks.WebApi.Features.Backups;

// GET /api/admin/backups (admin-backups.json). Every time and sentence is worded by the server; no secret is in it.
// Settings is null until something was saved. Runs are newest first, at most 20.
public sealed record AdminBackupsView(
    BackupPageState State,
    string Detail,
    bool CanRun,
    BackupFilesView Files,
    BackupSettingsView? Settings,
    BackupScheduleView Schedule,
    IReadOnlyList<BackupRegionView> Regions,
    IReadOnlyList<BackupRunView> Runs);
