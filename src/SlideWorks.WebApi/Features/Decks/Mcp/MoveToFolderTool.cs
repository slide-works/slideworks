using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class MoveToFolderTool
{
    // What an agent sends for no folder.
    private const string NONE = "none";

    [McpServerTool(Name = "move_to_folder")]
    [Description("Put a deck in one of the person's folders, or take it out of its folder. It works on the person's own decks and on decks shared with them. A deck inside another deck the person has can't be filed by itself: it follows that deck. Folders are private to the person: filing a deck changes nothing for anyone else.")]
    public Task<CallToolResult> MoveToFolder(
        IDeckFolders folders,
        [Description("The deck's id.")] string deck,
        [Description("The folder's id, from list_decks, or \"none\" to take the deck out of its folder. The result's folder is then null.")] string folder)
        => McpToolErrors.Run(async () =>
        {
            var folderId = folder == NONE ? null : folder;
            await folders.MoveDeckAsync(deck, folderId);
            return new MoveToFolderResult(deck, folderId);
        });
}
