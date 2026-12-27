namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The leaderboard after question After (C10): the first three rows, and the biggest climber from below them or null.
public sealed record QuizBoard(int After, IReadOnlyList<QuizRow> Rows, QuizRow? Climber);
