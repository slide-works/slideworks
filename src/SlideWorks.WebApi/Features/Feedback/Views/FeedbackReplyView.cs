namespace SlideWorks.WebApi.Features.Feedback.Views;

// One reply of a feedback thread (SW-2070), oldest-first within its thread. ApprovalStatus follows the same D4 rule
// as top-level comments: auto-approved for a person who can edit the deck, pending otherwise; agent replies are always
// approved via the AnswerAsync path.
public sealed record FeedbackReplyView(string Id, string AuthorName, bool ByAgent, bool IsMe, string Body, string ApprovalStatus, string? RejectionReason, string AtLabel);
