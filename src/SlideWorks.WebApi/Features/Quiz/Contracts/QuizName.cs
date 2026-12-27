namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The 200 of PUT /api/join/{code}/quiz/name and of GET .../quiz/suggestion (quiz-actions.json "name" and "suggestion").
public sealed record QuizName(string Name);
