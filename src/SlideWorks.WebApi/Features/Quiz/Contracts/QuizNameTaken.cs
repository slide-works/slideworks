namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The 409 of PUT /api/join/{code}/quiz/name (quiz-actions.json "nameTaken"): Error is name_taken, Suggestion a free name.
public sealed record QuizNameTaken(string Error, string Suggestion);
