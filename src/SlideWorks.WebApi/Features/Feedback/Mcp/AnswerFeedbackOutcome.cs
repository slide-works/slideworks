namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// One outcome of answer_feedback, one per entry given (SW-2070): applied, or refused with why. Reason is null when
// applied is true.
public sealed record AnswerFeedbackOutcome(string Comment, bool Applied, string? Reason);
