namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One question of QuizResults as it was asked: Correct is 1-based, and Counts has one number for each option.
public sealed record QuizResultsQuestion(string Question, IReadOnlyList<string> Options, int Correct, IReadOnlyList<int> Counts);
