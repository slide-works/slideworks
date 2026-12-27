namespace SlideWorks.Core.Polls.Quiz;

// One player's counted answer to one question: the option picked and the time it took.
public sealed record QuizAnswer(int Pick, int ElapsedMs);
