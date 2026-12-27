using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class DeleteDeckTool
{
    [McpServerTool(Name = DeckDeletion.TOOL, Destructive = true)]
    [Description("Delete a deck you own. Before calling this tool, ask the person to confirm deletion of the specific deck by its title. Pass confirmed=true only after their explicit approval. Deletion removes access for everyone the deck is shared with too. A false confirmation is rejected. The deck moves to the owner's Trash and remains inaccessible until the owner restores it. End any live session and close the presentation first. Only the owner can delete a deck. A deck can hold other decks, its parent deck being this one (list_decks gives each deck's parent). Before asking about such a parent, tell the person how many of their decks go to Trash with it and name them by title, then pass those ids as inside. Decks other people own that are inside it are not deleted: they come out and stay with their owners. If the list is wrong, nothing is deleted and the answer says what is inside now.")]
    public Task<CallToolResult> DeleteDeck(
        DeckDeletion deletion,
        [Description("The id of the specific deck the person approved deleting.")] string deck,
        [Description("Required explicit confirmation. Pass true only after the person approves deletion of this specific deck by title; false is rejected.")] bool confirmed,
        [Description("The ids of the person's own decks inside this one, all of them, as you named them to the person. Leave it out when the deck holds none.")] string[]? inside = null)
        => McpToolErrors.Run(async () =>
        {
            var gone = await deletion.DeleteAsync(deck, confirmed, inside, DeckDeletion.TOOL);
            return new DeleteDeckResult(true, gone.DecksInside, gone.DecksMovedOut);
        });
}
