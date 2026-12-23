using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Files;

public static class PageFileViews
{
    public static PageFileView From(PageFileRecord file, IDisplayDates dates)
    {
        var via = file.ChangedVia == ActorVia.Mcp ? "MCP" : "the web";
        return new PageFileView(file.Id, file.Name, file.Bytes, file.IsText, file.Sha256, $"{dates.Ago(file.CreatedAt)}, {file.ChangedByName} via {via}");
    }
}
