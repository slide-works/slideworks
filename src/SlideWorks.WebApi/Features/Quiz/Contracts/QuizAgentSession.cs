using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One talk in QuizAgentResults: when it started, and its last run's scoring, leaderboard (best first) and closed questions.
public sealed record QuizAgentSession(
    DateTimeOffset StartedAt, QuizScoringMode Scoring, IReadOnlyList<QuizPlace> Leaderboard, IReadOnlyList<QuizAgentQuestion> Questions);
