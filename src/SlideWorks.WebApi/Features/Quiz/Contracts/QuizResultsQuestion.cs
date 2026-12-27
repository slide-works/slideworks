namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One question of QuizResults as it was asked: Number is its 1-based number in the quiz, so one never asked leaves a gap,
// Correct is 1-based, and Counts has one number for each option.
public sealed record QuizResultsQuestion(int Number, string Question, IReadOnlyList<string> Options, int Correct, IReadOnlyList<int> Counts);
