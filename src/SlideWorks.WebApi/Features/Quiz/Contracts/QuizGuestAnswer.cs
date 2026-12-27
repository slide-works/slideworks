namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// A guest's answer to the question on screen (C10): the 0-based option picked, and the time from the opening to its
// arrival.
public sealed record QuizGuestAnswer(int Pick, int ElapsedMs);
