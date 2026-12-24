namespace SlideWorks.WebApi.Features.TeamDirectory;

public interface IDirectoryStatus
{
    // Null when no team directory is set up.
    Task<DirectoryView?> ViewAsync();
}
