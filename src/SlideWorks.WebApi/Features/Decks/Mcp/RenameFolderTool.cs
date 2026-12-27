using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class RenameFolderTool
{
    [McpServerTool(Name = "rename_folder")]
    [Description("Rename one of the person's folders. Its decks stay in it. Folders are private to the person: nobody else sees them.")]
    public Task<CallToolResult> RenameFolder(
        IDeckFolders folders,
        [Description("The folder's id, from list_decks.")] string folder,
        [Description("The new name, up to 60 characters.")] string name)
        => McpToolErrors.Run(async () => FolderResult.From(await folders.RenameAsync(folder, name)));
}
