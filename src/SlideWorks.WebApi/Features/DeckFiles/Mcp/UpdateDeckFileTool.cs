using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// update_deck_file: renames a file, changes its note or sets the slides it belongs to.
[McpServerToolType]
public sealed class UpdateDeckFileTool
{
    [McpServerTool(Name = "update_deck_file", Idempotent = true)]
    [Description("Rename a file kept with a deck, change its note or set which slides it belongs to. Files are for presenters. Send only what changes. To change the file's bytes, call upload_deck_file with replaces.")]
    public Task<CallToolResult> UpdateDeckFile(
        IDeckFileLinks links,
        ICurrentActor actor,
        [Description("The file's `df_…` id, as list_deck_files gives it.")] string file,
        [Description("The new name (up to 120 characters, no slashes).")] string? name = null,
        [Description("The whole list of slide numbers the file belongs to; [] links it to none.")] IReadOnlyList<int>? slides = null,
        [Description("The new note, up to 300 characters; \"\" clears it.")] string? note = null,
        CancellationToken cancellationToken = default)
        => McpToolErrors.Run(() => links.UpdateAsync(file, name, slides, note, actor, cancellationToken));
}
