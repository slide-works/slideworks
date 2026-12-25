using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Polls.Mcp;

[McpServerToolType]
public sealed class ClosePollTool
{
    [McpServerTool(Name = "close_poll")]
    [Description("Close a poll slide's open round in a deck you can edit that a person has taken live. The round's result is kept; closing doesn't start another. Returns the presenter's view of the poll: phase, round number, answered, joined, counts and settings. A question slide (scales, ranking, points, grid, guess or pin) closes the same way; its view has ask and, in place of counts, results (order and winner there are 0-based positions in options; scale counts run from the lowest step). get_poll_results's description explains the results of a grid, a guess and a pin; a grid's single places aren't given. On a guess, settings holds the real number when one is set; guests don't know it until the presenter shows the answer.")]
    public Task<CallToolResult> ClosePoll(
        PollAgentAccess access,
        [Description("The deck's id.")] string deck,
        [Description("The poll slide's 1-based number, as get_deck gave it.")] int slide)
        => McpToolErrors.Run(() => access.CloseAsync(deck, slide));
}
