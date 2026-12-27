namespace SlideWorks.Core.Polls.Quiz;

// One step of a quiz slide. Question is 1-based: the question shown, or the one a leaderboard follows; null on the start
// and winners steps. Revealed is how many places the winners step shows, 0 to 3; 0 on every other step.
public sealed record QuizStep(QuizStepStage Stage, int? Question, int Revealed);
