using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// update_page: the owner, or someone with Can edit, changes the fields and files given and, when visibility is given, who can see the page (the owner's alone).
[McpServerToolType]
public sealed class UpdatePageTool
{
    [McpServerTool(Name = "update_page")]
    [Description("Change a page you own or can edit, giving only the fields that change. Only the owner changes visibility: making it private takes it out of other people's playbooks and makes your own public playbooks that use it private, so tell the person how many (list_pages shows usedIn) before you do. A stale revision is refused and changes nothing.")]
    public Task<CallToolResult> UpdatePage(
        IPageQueries queries,
        IPageCommands pages,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The page's `pg_…` id, or its short name as list_pages gives it. A short name that matches more than one page is refused with the candidates: ask the person which one.")] string page,
        [Description("The new name.")] string? name = null,
        [Description("The new short name.")] string? shortName = null,
        [Description("The new one-line purpose.")] string? purpose = null,
        [Description("The new text, as plain text.")] string? text = null,
        [Description("\"private\" or \"public\". Leave it out to keep who can see the page.")] string? visibility = null,
        [Description("The whole list of the page's file ids (`pf_…`), in order: those it keeps, as get_page lists them, and new ones from upload_page_file. A file left out is removed from the page. Leave files out to keep them all.")] IReadOnlyList<string>? files = null,
        [Description("The revision you last read. A different one is refused as stale and changes nothing. Leave it out to use the current one.")] long? revision = null)
        => McpToolErrors.Run(async () =>
        {
            var wanted = visibility == null ? (Visibility?)null : PageVisibilityChange.Parse(visibility);
            var target = await PageTarget.ResolveAsync(queries, actor, page, "update_page");
            var fieldChanged = name != null || shortName != null || purpose != null || text != null || files != null;
            var current = fieldChanged
                ? await pages.UpdateAsync(actor, target.Id, new PagePatch(name, shortName, purpose, text, files), revision)
                : target;

            if (wanted is not { } change)
            {
                return new UpdatePageResult(new PageRef(current.Id, current.ShortName, current.Name, current.Visibility), current.Revision, PageUrls.Editor(urls, current.Id), 0, []);
            }

            var applied = await PageVisibilityChange.ApplyAsync(pages, actor, current.Id, change, fieldChanged);
            var madePrivate = change == Visibility.Private;
            return new UpdatePageResult(
                new PageRef(current.Id, current.ShortName, current.Name, applied.Visibility),
                current.Revision,
                PageUrls.Editor(urls, current.Id),
                madePrivate ? applied.OthersLosing : 0,
                madePrivate ? applied.PlaybooksMadePrivate : []);
        });
}
