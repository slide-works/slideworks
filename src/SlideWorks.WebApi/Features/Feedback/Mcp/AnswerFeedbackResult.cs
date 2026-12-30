namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// answer_feedback's result (SW-2070): one outcome per entry given, in the same order. A JSON object (not a bare array)
// so it carries structured content over MCP, the same reason every list-returning tool here wraps its array.
public sealed record AnswerFeedbackResult(IReadOnlyList<AnswerFeedbackOutcome> Outcomes);
