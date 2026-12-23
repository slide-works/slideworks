using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class RestoreDeckTool
{
    [McpServerTool(Name = DeckRecovery.TOOL, Destructive = true)]
    [Description("Restore a deleted deck you own from Trash. This restores its previous sharing and links, so other people may access it again. Before calling, ask the person to confirm restoration of the specific deck by title and explain that previous sharing resumes. Pass confirmed=true only after explicit approval. Use list_deleted_decks to find the deck. Does not restart live sessions.")]
    public Task<CallToolResult> RestoreDeck(
        DeckRecovery recovery,
        [Description("The id of the specific deleted deck the person approved restoring.")] string deck,
        [Description("Required explicit confirmation that the person approved restoring this deck and its previous sharing; false is rejected.")] bool confirmed)
        => McpToolErrors.Run(async () =>
        {
            await recovery.RestoreAsync(deck, confirmed, DeckRecovery.TOOL);
            return new RestoreDeckResult(true);
        });
}
