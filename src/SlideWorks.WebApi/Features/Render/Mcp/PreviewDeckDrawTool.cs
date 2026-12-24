using System.ComponentModel;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Render.Mcp;

// preview_deck with server previews on: every picture comes from the server. ServerPreviewTools lists it in place of
// PreviewDeckTool.
public static class PreviewDeckDrawTool
{
    [Description("Preview a deck you own. The server draws the slides (every slide unless you list some) and returns a picture of each, `findings` (the problems found on those slides: fix every error and warning, then preview again), the player link and instructions. It names any slide that wasn't drawn. Look at every picture before you say the deck is done.")]
    public static Task<CallToolResult> PreviewDeck(
        [Description("The deck's id.")] string deck,
        [Description("The 1-based slide numbers to preview. Leave out for every slide.")] int[]? slides = null,
        [Description("A language code such as \"th\" to preview the slides in that language. Leave out for the primary language.")] string? language = null)
        // TODO: replaced by the drawing of the deck's slides.
        => McpToolErrors.RunWithImages(() => Task.FromResult(McpToolErrors.Refusal("Not built yet")));
}
