namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One player of QuizResults. Answers has one entry for each question, in the questions' order.
public sealed record QuizResultsPerson(string Name, int Place, int Points, int TimeMs, IReadOnlyList<QuizResultsAnswer> Answers);
