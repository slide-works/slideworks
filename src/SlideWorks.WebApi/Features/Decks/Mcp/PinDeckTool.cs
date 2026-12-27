using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class PinDeckTool
{
    [McpServerTool(Name = "pin_deck")]
    [Description("Pin a deck to the top of the person's decks page, or unpin it. It works on the person's own decks and on decks shared with them. Pins are private to the person: pinning changes nothing for anyone else.")]
    public Task<CallToolResult> PinDeck(
        IDeckFolders folders,
        [Description("The deck's id.")] string deck,
        [Description("True to pin the deck, false to unpin it.")] bool pinned)
        => McpToolErrors.Run(async () =>
        {
            await folders.SetPinnedAsync(deck, pinned);
            return new PinDeckResult(deck, pinned);
        });
}
