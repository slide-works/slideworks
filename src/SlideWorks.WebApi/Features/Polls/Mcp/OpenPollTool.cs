using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Polls.Mcp;

[McpServerToolType]
public sealed class OpenPollTool
{
    [McpServerTool(Name = "open_poll")]
    [Description("Open a poll slide's round so the audience can answer, in a deck you can edit that a person has taken live (a join code is showing). Needs a poll with no round yet, or a drafted one, and no other slide's poll open. You can't reveal the counts, show the answer or start a new round: the presenter does. Returns the presenter's view of the poll: phase, round number, answered, joined, counts and settings. A question slide (scales, ranking, points, grid, guess or pin) opens the same way; its view has ask and, in place of counts, results (order and winner there are 0-based positions in options; scale counts run from the lowest step). get_poll_results's description explains the results of a grid, a guess and a pin; a grid's single places aren't given. On a guess, settings holds the real number when one is set; guests don't know it until the presenter shows the answer.")]
    public Task<CallToolResult> OpenPoll(
        PollAgentAccess access,
        [Description("The deck's id.")] string deck,
        [Description("The poll slide's 1-based number, as get_deck gave it.")] int slide)
        => McpToolErrors.Run(() => access.OpenAsync(deck, slide));
}
