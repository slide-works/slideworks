using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Render.Mcp;

[McpServerToolType]
public sealed class PreviewDeckTool
{
    [McpServerTool(Name = "preview_deck", ReadOnly = true)]
    [Description("Preview a deck you own. Returns one render URL pattern with {slide} in it, the slide numbers to put there (every slide unless you list some), a picture of each slide, `findings` (the problems found on those slides: fix every error and warning, then preview again), and instructions. When a picture is attached for every slide, look at those and stop there: no browser is needed. Only a slide without a picture needs a screenshot of its URL at 1920x1080. Look at every picture before you say the deck is done. The URL expires in 10 minutes.")]
    public async Task<CallToolResult> PreviewDeck(
        DeckPreviews previews,
        [Description("The deck's id.")] string deck,
        [Description("The 1-based slide numbers to preview. Leave out for every slide.")] int[]? slides = null,
        [Description("A language code such as \"th\" to preview the slides in that language. Leave out for the primary language.")] string? language = null)
    {
        try
        {
            McpArgumentCheck.ArgumentsBound();
            var outcome = await previews.PreviewAsync(deck, slides, language);
            return McpToolErrors.WithImages(outcome.Result, outcome.Images);
        }
        catch (Exception error) when (error is BadRequestException or NotFoundException or ConflictException)
        {
            return McpToolErrors.Refusal(error.Message);
        }
    }
}
