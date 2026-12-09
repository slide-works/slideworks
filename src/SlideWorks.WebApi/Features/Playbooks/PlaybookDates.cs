using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// The pre-worded dates of the playbook views, in the viewer's time zone and from the app's clock (IDisplayDates).
public static class PlaybookDates
{
    // "2 min ago", for a row of the list.
    public static string Updated(IDisplayDates dates, PlaybookRecord playbook) => dates.Ago(playbook.UpdatedAt);

    // "3 Dec 2026".
    public static string Created(IDisplayDates dates, PlaybookRecord playbook) => dates.Format(playbook.CreatedAt);

    // "2 min ago, Claude via MCP": who saved it last and how (D24).
    public static string LastEdit(IDisplayDates dates, PlaybookRecord playbook)
        => $"{dates.Ago(playbook.UpdatedAt)}, {playbook.UpdatedByName} via {(playbook.UpdatedVia == ActorVia.Mcp ? "MCP" : "the web")}";
}
