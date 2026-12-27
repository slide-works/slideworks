namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The body of POST .../quiz/{slide}/time (quiz-actions.json "time"): QuizActionRequest's, with C2's seconds. 10 is the only
// value taken.
public sealed record QuizTimeRequest(string? Run, int? Question, int? Seconds);
