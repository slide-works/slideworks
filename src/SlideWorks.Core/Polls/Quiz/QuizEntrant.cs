namespace SlideWorks.Core.Polls.Quiz;

// A player of a run. CameAt orders the players who share a place.
public sealed record QuizEntrant(Guid Player, DateTimeOffset CameAt);
