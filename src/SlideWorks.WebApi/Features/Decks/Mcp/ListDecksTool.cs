using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

[McpServerToolType]
public sealed class ListDecksTool
{
    [McpServerTool(Name = "list_decks", ReadOnly = true)]
    [Description("List the decks of the person you act for (access owner), then the decks shared with them, view-only ones too (access write or read), each group most recently changed first: each one's id (pass it as deck to other tools), title, subtitle, slide count, sharing level, player url and when it last changed. A deck with access read can be opened at its url but not read with get_deck or changed. parent is the id of the deck it is inside, or null; hidden_parent is true when their own deck is inside a deck that is no longer shared with them. folder (an id from folders, or null) and pinned are private to them; a deck inside a parent is in the parent's folder, so its own folder is null. folders lists their folders.")]
    public Task<CallToolResult> ListDecks(DeckQueries queries)
        => McpToolErrors.Run(queries.ListForAgentAsync);
}
