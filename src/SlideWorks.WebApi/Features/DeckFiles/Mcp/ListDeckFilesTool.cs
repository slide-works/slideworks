using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// list_deck_files: the files kept with a deck, each with an address to download it.
[McpServerToolType]
public sealed class ListDeckFilesTool
{
    [McpServerTool(Name = "list_deck_files", ReadOnly = true)]
    [Description("List the files kept with a deck you own or can edit: handouts, worksheets and sources, for presenters. Each has its id, name, size, version, slide numbers, note and a download_url; run curl -o <name> \"<download_url>\" to read one. expires says how long the addresses stay open.")]
    public Task<CallToolResult> ListDeckFiles(
        IDeckFileLinks links,
        ICurrentActor actor,
        [Description("The deck's id, as create_deck returned it.")] string deck,
        CancellationToken cancellationToken = default)
        => McpToolErrors.Run(() => links.ListAsync(deck, actor, cancellationToken));
}
