namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// One entry of answer_feedback's entries (SW-2070): a top-level comment's id, whether the agent changed the slide
// because of it, and its reply.
public sealed record AnswerFeedbackEntry(string Comment, bool Changed, string Reply);
