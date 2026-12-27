namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One person in QuizPlayerList: Player is the player's random id, never the guest's.
public sealed record QuizPlayerName(string Player, string Name);
