namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// GET .../quiz/{slide}/players (quiz-actions.json "players", C7): the session's players, newest first, 200 at most. More is
// how many are not listed, 0 when all are.
public sealed record QuizPlayerList(IReadOnlyList<QuizPlayerName> Players, int More);
