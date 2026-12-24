using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// list_pages: the caller's pages, those shared with them and other people's public ones, 50 a page, without their text.
[McpServerToolType]
public sealed class ListPagesTool
{
    [McpServerTool(Name = "list_pages", ReadOnly = true)]
    [Description("List the pages (reusable prompts) you can use, your own, then those shared with you, then other people's public ones, with how many playbooks use each but no text. Pick by purpose, then call get_page; pass nextCursor back as cursor for the next 50.")]
    public Task<CallToolResult> ListPages(
        IPageQueries pages,
        ICurrentActor actor,
        [Description("Only pages whose name, short name, purpose or owner's name contains this.")] string? query = null,
        [Description("\"all\" (the default), \"yours\", \"shared\" or \"public\".")] string? scope = null,
        [Description("The nextCursor of the previous result.")] string? cursor = null)
        => McpToolErrors.Run(async () =>
        {
            var view = await pages.ListAsync(actor, PageScopes.Parse(scope), query, cursor);
            var entries = view.Pages
                .Select(p => new PageListEntry(p.Id, p.ShortName, p.Name, p.Purpose, p.Visibility, p.Source, p.Owner, p.Length, p.UsedIn, p.Files))
                .ToList();
            return new ListPagesResult(entries, view.NextCursor);
        });
}
