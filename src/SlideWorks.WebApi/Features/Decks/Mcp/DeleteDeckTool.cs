using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class DeleteDeckTool
{
    [McpServerTool(Name = DeckDeletion.TOOL, Destructive = true)]
    [Description("Delete a deck you own. Before calling this tool, ask the person to confirm deletion of the specific deck by its title. Pass confirmed=true only after their explicit approval. Deletion removes access for everyone the deck is shared with too. A false confirmation is rejected. The deck moves to the owner's Trash and remains inaccessible until the owner restores it. End any live session and close the presentation first. Only the owner can delete a deck.")]
    public Task<CallToolResult> DeleteDeck(
        DeckDeletion deletion,
        [Description("The id of the specific deck the person approved deleting.")] string deck,
        [Description("Required explicit confirmation. Pass true only after the person approves deletion of this specific deck by title; false is rejected.")] bool confirmed)
        => McpToolErrors.Run(async () =>
        {
            // TODO(B3): the tool takes inside (C6) and passes it on.
            await deletion.DeleteAsync(deck, confirmed, inside: null, DeckDeletion.TOOL);
            return new DeleteDeckResult(true);
        });
}
