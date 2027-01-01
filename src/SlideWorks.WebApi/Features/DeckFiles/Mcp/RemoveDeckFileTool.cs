using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// remove_deck_file: takes a file off a deck (a soft delete).
[McpServerToolType]
public sealed class RemoveDeckFileTool
{
    [McpServerTool(Name = "remove_deck_file", Destructive = true)]
    [Description("Remove a file kept with a deck (a soft delete: its versions are kept). Ask the person first.")]
    public Task<CallToolResult> RemoveDeckFile(
        IDeckFileLinks links,
        ICurrentActor actor,
        [Description("The file's `df_…` id, as list_deck_files gives it.")] string file,
        CancellationToken cancellationToken = default)
        => McpToolErrors.Run(() => links.RemoveAsync(file, actor, cancellationToken));
}
