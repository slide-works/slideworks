namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// GET /api/decks/{id}/quiz-results (quiz-results.json "list", C14): each played quiz of each session, newest first.
public sealed record QuizResultsList(IReadOnlyList<QuizResultsEntry> Sessions);
