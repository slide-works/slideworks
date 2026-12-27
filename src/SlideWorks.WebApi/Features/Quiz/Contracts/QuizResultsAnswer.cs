namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// A player's answer to one question: Pick is the 0-based option, and null with ElapsedMs when they sent none.
public sealed record QuizResultsAnswer(int? Pick, bool Right, int? ElapsedMs);
