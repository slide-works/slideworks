using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Feedback.Mcp;

[McpServerToolType]
public sealed class GetFeedbackTool
{
    [McpServerTool(Name = "get_feedback", ReadOnly = true)]
    [Description("Read the feedback left on a deck's slides (SW-2070), oldest-first within each slide and each thread: approved comments only (pending and rejected are hidden from the agent view). WaitingForApproval counts items still waiting for the owner's approval (pending threads and pending replies inside approved threads). Give slide to read one slide only. Needs edit access to the deck (404 \"Deck not found\" otherwise).")]
    public Task<CallToolResult> GetFeedback(
        FeedbackAgentAccess access,
        [Description("The deck's id.")] string deck,
        [Description("Only this slide's feedback, by its 1-based number.")] int? slide = null)
        => McpToolErrors.Run(async () =>
        {
            var view = await access.GetAsync(deck);
            return AgentFeedbackView.From(view, slide);
        });
}
