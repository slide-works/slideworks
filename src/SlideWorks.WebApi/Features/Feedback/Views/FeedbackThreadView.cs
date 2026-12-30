namespace SlideWorks.WebApi.Features.Feedback.Views;

// A top-level comment (SW-2070), oldest-first within its slide. ApprovalStatus is "pending", "approved" or "rejected"
// (FeedbackComment.ApprovedAt/RejectedAt, mutually exclusive); RejectionReason is set only once rejected, and an
// empty reason stores as null. Resolved is set only through answer_feedback (D11); anyone who can comment may reopen it.
public sealed record FeedbackThreadView(
    string Id,
    string AuthorName,
    bool ByAgent,
    bool IsMe,
    string Body,
    string ApprovalStatus,
    string? RejectionReason,
    bool Resolved,
    string AtLabel,
    IReadOnlyList<FeedbackReplyView> Replies);
