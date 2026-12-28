using System.ComponentModel;
using System.Text.Json;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Templates.Mcp;

// check_layout: what the review page of a custom layout would list, for a layout of the draft or one not uploaded yet.
[McpServerToolType]
public sealed class CheckLayoutTool
{
    [McpServerTool(Name = "check_layout", ReadOnly = true)]
    [Description("Check a custom layout the way its review page does, before you ask a person to approve it. Give layout for one the draft lists in customLayouts, or document to try one without uploading it: nothing is stored. The server draws the layout in the template's fonts and colours with sample content (on dark too when it takes both) and with every slot at its maximum, and returns whether it passed, whether it is approved, and each finding: its check (safeArea, contrast, or drawn when a render failed), the render, the element (a class of yours, or the start of a text), its box in slide pixels for safeArea, and a message. The first 20 safeArea findings are listed. A picture of the maximum render is attached. not_checked names enum values no render shows. A document the upload would refuse answers refused, with each path, code and message. The maximum render has every list at its max items, every text at its max length in wide words, every optional slot set and every enum at its longest value, and must stay inside x 120 to 1800 and y 150 to 996. Only a person can approve, at review_url.")]
    public Task<CallToolResult> CheckLayout(
        LayoutChecking checking,
        [Description("The template's `tpl_…` id, as create_template or list_templates gives it.")] string template,
        [Description("The name of a custom layout in the template's draft, as get_template lists it. Leave it out when you give document.")] string? layout = null,
        [Description("A layout to try without uploading it: the JSON document { markup, css, slots } that upload_asset takes as a file. Leave it out when you give layout.")] JsonElement? document = null,
        CancellationToken ct = default)
        => McpToolErrors.RunWithImages(() => checking.CheckAsync(template, layout, document, ct));
}
