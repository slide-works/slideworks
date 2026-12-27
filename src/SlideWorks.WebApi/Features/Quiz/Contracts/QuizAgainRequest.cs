namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The body of POST .../quiz/{slide}/again (quiz-actions.json "again", C7): the run on screen.
public sealed record QuizAgainRequest(string? Run);
