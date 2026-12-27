using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class CreateFolderTool
{
    [McpServerTool(Name = "create_folder")]
    [Description("Make a folder on the person's decks page. Folders are private to the person: nobody else sees them or what is in them. Put a deck in it with move_to_folder.")]
    public Task<CallToolResult> CreateFolder(
        IDeckFolders folders,
        [Description("The folder's name, up to 60 characters. The person can't have two folders with the same name, ignoring case.")] string name)
        => McpToolErrors.Run(async () => FolderResult.From(await folders.CreateAsync(name)));
}
