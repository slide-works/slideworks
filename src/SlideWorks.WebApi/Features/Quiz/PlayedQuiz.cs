using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz;

// One run with at least one counting round (QuizCounting). Title is the slide's title as it is now, also of a deleted slide,
// and the deck's when the slide has none any more.
public sealed record PlayedQuiz(
    Guid Run, Guid SlideId, Guid SessionId, DateTimeOffset StartedAt, QuizScoringMode Scoring, string Title);
