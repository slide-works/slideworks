using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class ListDeletedDecksTool
{
    [McpServerTool(Name = "list_deleted_decks", ReadOnly = true)]
    [Description("List the deleted decks in the person's Trash, most recently deleted first. Only their own decks are listed, with id, title and deletion label. A deck that went to Trash holding others is listed once, with their titles in decksInside. These decks are inaccessible until restored with restore_deck; restoring also restores their previous sharing and links.")]
    public Task<CallToolResult> ListDeletedDecks(DeckRecovery recovery)
        => McpToolErrors.Run(() => recovery.ListAsync());
}
