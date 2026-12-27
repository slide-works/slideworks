using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class DeleteFolderTool
{
    [McpServerTool(Name = "delete_folder", Destructive = true)]
    [Description("Delete one of the person's folders. Its decks are not deleted: they are then in no folder. Folders are private to the person. Before calling this tool, ask the person to confirm deletion of the specific folder by its name. Pass confirmed=true only after their explicit approval. A false confirmation is rejected.")]
    public Task<CallToolResult> DeleteFolder(
        IDeckFolders folders,
        [Description("The folder's id, from list_decks.")] string folder,
        [Description("Required explicit confirmation. Pass true only after the person approves deletion of this specific folder by name; false is rejected.")] bool confirmed)
        => McpToolErrors.Run(async () =>
        {
            if (!confirmed)
            {
                throw new BadRequestException("Confirm deletion of the specific folder before deleting it");
            }
            await folders.DeleteAsync(folder);
            return new DeleteFolderResult(true);
        });
}
