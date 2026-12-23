using SlideWorks.WebApi.Features.Pages.Views;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// One file in the Files list of get_page and try_page. Path is where the agent saves it: the page's short name, then the
// file's name.
public sealed record PageFileEntry(string Id, string Path, long Bytes, bool IsText, string Sha256, string LastChanged)
{
    public static IReadOnlyList<PageFileEntry> ListFrom(string shortName, IReadOnlyList<PageFileView> files)
        => [.. files.Select(f => new PageFileEntry(f.Id, $"{shortName}/{f.Name}", f.Bytes, f.IsText, f.Sha256, f.Changed))];
}
