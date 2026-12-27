using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// GET /api/decks/{id}/quiz-results/{run} (quiz-results.json "run", C14): who picked what, for people who can present.
// PlayedOn is ready to show. People are in the order of their places.
public sealed record QuizResults(
    string Title,
    string PlayedOn,
    QuizScoringMode Scoring,
    IReadOnlyList<QuizResultsQuestion> Questions,
    IReadOnlyList<QuizResultsPerson> People);
