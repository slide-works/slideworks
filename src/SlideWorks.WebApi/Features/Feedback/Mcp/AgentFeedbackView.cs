using SlideWorks.WebApi.Features.Feedback.Views;

namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// get_feedback's result (SW-2070): the approved comments only. What waits for approval is just counted, so a reviewer's
// comment reaches the author's agent only once someone who can edit the deck has approved it (D4). A rejected comment is
// left out altogether.
public sealed record AgentFeedbackView(int WaitingForApproval, IReadOnlyList<DeckFeedbackSlideView> Slides)
{
    public static AgentFeedbackView From(DeckFeedbackView feedback, int? slide)
    {
        var asked = feedback.Slides.Where(s => slide == null || s.Slide == slide).ToList();
        var approved = asked
            .Select(s => s with { Threads = [.. s.Threads.Where(t => t.ApprovalStatus == "approved")] })
            .Where(s => s.Threads.Count > 0)
            .ToList();
        return new AgentFeedbackView(asked.Sum(s => s.Threads.Count(t => t.ApprovalStatus == "pending")), approved);
    }
}
