namespace SlideWorks.WebApi.Features.TeamDirectory.Data;

// How a sync run ended, or Running. Stored by name.
public enum DirectorySyncResult
{
    Running,
    Synced,
    Failed,
    Refused,
}
