namespace SlideWorks.Core.Polls.Quiz;

// A closed round that counts for its question. CorrectOption is numbered the same way as QuizAnswer.Pick. LimitMs is the
// round's full time with any added time. Answers are by player; a player without one did not answer.
public sealed record QuizCountingRound(int CorrectOption, int LimitMs, IReadOnlyDictionary<Guid, QuizAnswer> Answers);
