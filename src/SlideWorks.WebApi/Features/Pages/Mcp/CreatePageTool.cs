using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// create_page: a new page owned by the caller, Private unless visibility says public.
[McpServerToolType]
public sealed class CreatePageTool
{
    [McpServerTool(Name = "create_page")]
    [Description("Save a new page: a reusable prompt that can produce one or more slides. It runs in a playbook, or on its own as a try with try_page. It starts private unless visibility is \"public\". Offer this when the person says 'save that as a page'.")]
    public Task<CallToolResult> CreatePage(
        IPageCommands pages,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The page's name, as people see it, such as 'ShipLean sprint data'. Up to 80 characters.")] string name,
        [Description("A short name unique among your pages: lowercase letters, digits and hyphens, 2 to 40 characters, such as 'shiplean-sprint-data'.")] string shortName,
        [Description("One line on what the page is for, up to 160 characters.")] string purpose,
        [Description("The page's text, as plain text. Up to 50,000 characters.")] string text,
        [Description("\"private\" (the default) or \"public\".")] string? visibility = null)
        => McpToolErrors.Run(async () =>
        {
            var wanted = PageVisibilityChange.Parse(visibility ?? "private");
            var created = await pages.CreateAsync(actor, new PageWrite(name, shortName, purpose, text));
            var now = wanted == Visibility.Public
                ? (await PageVisibilityChange.ApplyAsync(pages, actor, created.Id, wanted, fieldsSaved: true)).Visibility
                : created.Visibility;
            return new CreatePageResult(new PageRef(created.Id, created.ShortName, created.Name, now), created.Revision, PageUrls.Editor(urls, created.Id));
        });
}
