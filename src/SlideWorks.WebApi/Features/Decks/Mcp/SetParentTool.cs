using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// set_parent: puts a deck inside a parent deck, or takes it out (C5), with the same rules as the Decks page.
[McpServerToolType]
public sealed class SetParentTool
{
    public const string TOOL = "set_parent";

    // The parent that means: take the deck out.
    public const string NONE = "none";

    [McpServerTool(Name = TOOL)]
    [Description("Put a deck inside a parent deck, or take it out. Decks go one level deep. To put a deck inside another, it must be yours and you need Can edit on the parent; the parent's owner can edit your deck too. To take one out, you must own the deck or the parent. Putting a deck in a shared parent shares it with the same people straight away, so tell the person who can now open it: now_shared_with says who the parent is open to when the move opened the deck to more people.")]
    public Task<CallToolResult> SetParent(
        IDeckFamilies families,
        [Description("The id of the deck to move.")] string deck,
        [Description("The id of the deck to put it inside, or \"none\" to take it out of the deck it is in.")] string parent)
        => McpToolErrors.Run(async () => SetParentResult.From(await families.SetParentAsync(deck, parent == NONE ? null : parent)));
}
