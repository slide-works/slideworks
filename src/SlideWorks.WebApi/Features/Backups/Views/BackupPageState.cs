namespace SlideWorks.WebApi.Features.Backups;

public enum BackupPageState
{
    NotSetUp,
    Locked,
    Running,
    Failing,
    Overdue,
    NeverRun,
    Ok,
}
