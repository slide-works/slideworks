namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The body of POST .../quiz/{slide}/start, close, answer and replay (quiz-actions.json "action", C7): the run and the
// 1-based question the presenter is looking at. One that isn't on screen, a missing one included, is 409 wrong_phase.
public sealed record QuizActionRequest(string? Run, int? Question);
