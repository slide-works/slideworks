namespace SlideWorks.WebApi.Features.Feedback.Views;

// One reply of a feedback thread (SW-2070), oldest-first within its thread. Carries no approval state: replies are
// always auto-approved.
public sealed record FeedbackReplyView(string Id, string AuthorName, bool ByAgent, bool IsMe, string Body, string AtLabel);
