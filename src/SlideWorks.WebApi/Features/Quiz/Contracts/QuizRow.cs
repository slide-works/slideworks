namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One player on a board or the podium (C10). Player is the player's random id, never the guest's. Right is how many
// answers were right and TimeMs the total time. Moved is the places gained since the round before, null after the first.
public sealed record QuizRow(string Player, string Name, int Points, int Right, int TimeMs, int Place, int? Moved);
