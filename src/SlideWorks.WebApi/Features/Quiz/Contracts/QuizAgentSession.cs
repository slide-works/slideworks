using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One talk in QuizAgentResults: when it started, whether it is still running, and its last run's scoring, number of players,
// leaderboard (best first, the first rows only) and closed questions.
public sealed record QuizAgentSession(
    DateTimeOffset StartedAt,
    bool Open,
    QuizScoringMode Scoring,
    int Players,
    IReadOnlyList<QuizPlace> Leaderboard,
    IReadOnlyList<QuizAgentQuestion> Questions);
