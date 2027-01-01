namespace SlideWorks.WebApi.Features.Backups;

// By is null for a scheduled run and when that person is gone. Took and Size are null while it runs, Files also when none
// are copied.
public sealed record BackupRunView(
    string At,
    bool Scheduled,
    string? By,
    BackupRunResult Result,
    string? Took,
    string? Size,
    string? Files,
    int Passphrase,
    bool Deleted,
    string? Message);
