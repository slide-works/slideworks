using System.ComponentModel;
using System.Text.Json;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// try_page with server previews on: the server draws the page's slides. ServerPreviewTools lists it in place of
// TryPageTool.
public static class TryPageDrawTool
{
    [Description("Preview one page on its own: the server draws your slides, making no deck. Give page, or text that isn't saved yet, or both (text then replaces the page's saved text for this run). Call it without slides first: it returns the steps, the address to send image files to and the page's text, and draws nothing. Call it again with slides: it returns a picture of each drawn slide, the refused slides and those not drawn, the findings, and the url of a preview page that only the person can open. A short name that matches more than one page answers the candidates, so ask the person which one.")]
    public static Task<CallToolResult> TryPage(
        TryPageDrawing drawing,
        [Description("The page's `pg_…` id, or its short name as list_pages gives it. Leave it out to preview a new page from text alone.")] string? page = null,
        [Description("The page's text as it stands, when it isn't saved. Up to 50,000 characters.")] string? text = null,
        [Description("A template's ref, as list_templates gives it: a tpl_… id or a built-in name. Left out, the default template.")] string? template = null,
        [Description("The title of the slides, as a deck's title.")] string? title = null,
        [Description("The slides to draw, 1 to 60, each as add_slides takes it. An image slot names an uploaded file, or the id of a picture from image_guide. Leave it out to get the steps.")] JsonElement[]? slides = null,
        CancellationToken ct = default)
        => McpToolErrors.RunWithImages(() => drawing.CallAsync(page, text, template, title, slides, ct));
}
