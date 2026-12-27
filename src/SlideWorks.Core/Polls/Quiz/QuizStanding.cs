namespace SlideWorks.Core.Polls.Quiz;

// Where a player stands. Gained is the points of the last counting round. Moved is the places climbed in it (negative for
// places lost), null while there is at most one round.
public sealed record QuizStanding(Guid Player, int Points, int Right, int TimeMs, int Place, int? Moved, int Gained);
