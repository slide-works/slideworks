namespace SlideWorks.WebApi.Features.Polls.Contracts;

// Once a guess's real number is shown (SW-10 C6): how many others answered, and how many of them were further off.
public sealed record GuessStanding(int Others, int Further);
