namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The body of PUT /api/join/{code}/quiz/name (quiz-actions.json "nameRequest", C8). A missing name is name_required.
public sealed record QuizNameRequest(string? Name);
