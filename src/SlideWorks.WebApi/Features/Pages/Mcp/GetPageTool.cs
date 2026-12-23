using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// get_page: resolves an id or short name. One match answers the page with its text as structured content; several matches
// answer the candidates and tell the agent to ask.
[McpServerToolType]
public sealed class GetPageTool
{
    [McpServerTool(Name = "get_page", ReadOnly = true)]
    [Description("Read a page: its details, its text and the files that come with it (read one with get_page_file). A short name that matches more than one page answers the candidates, so ask the person which one.")]
    public Task<CallToolResult> GetPage(
        IPageQueries pages,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The page's `pg_…` id, or its short name as list_pages gives it.")] string page)
        => McpToolErrors.RunWithText(async () =>
        {
            var resolution = await pages.ResolveAsync(actor, page);
            if (resolution.Page is not { } view)
            {
                var candidates = PageTarget.CandidatesOf(resolution);
                return (PageTarget.AmbiguousText(page, "get_page", candidates), new GetPageResult(null, candidates));
            }

            var detail = new PageDetail(view.Id, view.ShortName, view.Name, view.Purpose, view.Visibility, PageSource.Of(view.Owner), view.Owner, view.Revision, view.Text, PageUrls.Editor(urls, view.Id), view.Files.Count == 0 ? null : PageFileEntry.ListFrom(view.ShortName, view.Files));
            return (view.Text, new GetPageResult(detail, null));
        });
}
