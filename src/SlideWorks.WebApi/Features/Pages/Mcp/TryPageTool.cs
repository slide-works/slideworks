using System.ComponentModel;
using System.Globalization;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// try_page: the brief for previewing one page on its own. It builds no deck and stores nothing; the agent follows the brief
// and draws the slides on its own computer (C2).
[McpServerToolType]
public sealed class TryPageTool
{
    [McpServerTool(Name = "try_page", ReadOnly = true)]
    [Description("Preview one page on its own: returns the steps and a script that draw its slides as pictures on your own computer, making no deck and storing nothing. Give page, or text that isn't saved yet, or both (text then replaces the page's saved text for this run). A short name that matches more than one page answers the candidates, so ask the person which one.")]
    public Task<CallToolResult> TryPage(
        IPageQueries pages,
        LocalPreviews previews,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The page's `pg_…` id, or its short name as list_pages gives it. Leave it out to preview a new page from text alone.")] string? page = null,
        [Description("The page's text as it stands, when it isn't saved. Up to 50,000 characters.")] string? text = null,
        [Description("A template's ref, as list_templates gives it: a tpl_… id or a built-in name. Left out, the default template.")] string? template = null,
        CancellationToken ct = default)
        => McpToolErrors.RunWithText(async () =>
        {
            if (page is null && text is null)
            {
                throw new BadRequestException("page: give a page, text, or both");
            }
            CheckText(text);

            PageEditorView? view = null;
            if (page is not null)
            {
                var resolution = await pages.ResolveAsync(actor, page);
                if (resolution.Page is null)
                {
                    var candidates = PageTarget.CandidatesOf(resolution);
                    return (PageTarget.AmbiguousText(page, "try_page", candidates), new TryPageResult(Candidates: candidates));
                }
                view = resolution.Page;
            }

            var preview = await previews.PrepareAsync(template, view?.Name, view?.ShortName, ct);
            var result = new TryPageResult(
                view is null ? null : new PageTrySummary(view.Id, view.ShortName, view.Name, view.Visibility, PageSource.Of(view.Owner), view.Owner, view.Revision, view.Text.Length),
                TryPageBrief.Steps(preview, view?.Files.Count > 0),
                view is null ? null : PageUrls.Editor(urls, view.Id),
                new TryPageTemplate(preview.TemplateRef, preview.TemplateName),
                preview.RenderUrl,
                preview.ExpiresInSeconds,
                preview.Folder,
                preview.Script,
                Files: view is null || view.Files.Count == 0 ? null : PageFileEntry.ListFrom(view.ShortName, view.Files));
            return (TryPageBrief.From(view, text, preview), result);
        });

    // The same words a page save refuses text with.
    private static void CheckText(string? text)
    {
        if (text is null)
        {
            return;
        }
        if (string.IsNullOrWhiteSpace(text))
        {
            throw new PageRefusedException(PageErrorCodes.TEXT_INVALID, "text", "The text is empty.");
        }
        if (text.Length > PageLimits.TEXT_MAX)
        {
            throw new PageRefusedException(PageErrorCodes.TEXT_INVALID, "text", $"The text is {text.Length.ToString("N0", CultureInfo.InvariantCulture)} characters. The limit is 50,000.");
        }
    }
}
