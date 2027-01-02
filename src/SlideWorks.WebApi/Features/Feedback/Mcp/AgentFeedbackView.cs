using SlideWorks.WebApi.Features.Feedback.Views;

namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// The agent's filtered view of a deck's feedback (SW-2183): only approved top-level threads, with only their
// approved replies, plus a count of items still waiting for the owner's approval (pending top-level threads and
// pending replies inside approved threads).
public sealed record AgentFeedbackView(int WaitingForApproval, IReadOnlyList<DeckFeedbackSlideView> Slides)
{
    public static AgentFeedbackView From(DeckFeedbackView feedback, int? slide)
    {
        var asked = feedback.Slides.Where(s => slide == null || s.Slide == slide).ToList();
        var approvedSlides = asked
            .Select(s => s with
            {
                Threads = [..s.Threads
                    .Where(t => t.ApprovalStatus == "approved")
                    .Select(t => t with { Replies = [..t.Replies.Where(r => r.ApprovalStatus == "approved")] })]
            })
            .Where(s => s.Threads.Count > 0)
            .ToList();
        var waitingCount =
            asked.Sum(s => s.Threads.Count(t => t.ApprovalStatus == "pending")) +
            asked.Sum(s => s.Threads
                .Where(t => t.ApprovalStatus == "approved")
                .Sum(t => t.Replies.Count(r => r.ApprovalStatus == "pending")));
        return new AgentFeedbackView(waitingCount, approvedSlides);
    }
}
