using System.ComponentModel;
using System.Text.Json.Nodes;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Features.Images.Drafts.Draw;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Images.Mcp;

// image_guide with server previews on: the server draws the picture. ServerPreviewTools lists it in place of
// ImageGuideTool.
public static class ImageGuideDrawTool
{
    [Description("Read this before you make a slide that shows how a system fits together, who calls whom, counts by day and hour, what drove a change, or any other data or diagram. Use the code layout for code and the chart layout for a simple chart first; call this when they can't show all of it, or the template doesn't allow them. Call it without kind first, even when you know the kind, because only that guide says how to check and place the picture. Without picture: returns the guide in Markdown, and with a kind that kind's data fields and sample and the address to send screenshot files to. With picture: the server draws it and returns it with its id, width, height and how long it is kept; put the id in an image slot.")]
    public static Task<CallToolResult> ImageGuide(
        ImageGuideDrawing drawing,
        [Description("The kind of picture: line, before-after, stacked, slope, heatmap, waterfall, small-multiples, architecture, sequence, browser, phones, trace, api, code, scatter, box-plot or confidence-interval. Left out, the general guide, or the picture's own kind.")] string? kind = null,
        [Description("A deck you can edit, to draw with its look. Not together with template.")] string? deck = null,
        [Description("A template's ref, as list_templates gives it, to draw with its look. Left out with no deck, the default template.")] string? template = null,
        [Description("The whole picture object, as the kind's sample shows it: kind, slot, surface and data. Leave it out to read the guide.")] JsonObject? picture = null,
        CancellationToken ct = default)
        => McpToolErrors.RunWithImages(() => drawing.CallAsync(kind, deck, template, picture, ct));
}
