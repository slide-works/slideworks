namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// What get_poll_results returns for a quiz slide (C14): for each talk that played it, oldest first, the leaderboard and each
// question's totals. ResultsPage is where the people who can present see who picked what, which this never holds.
public sealed record QuizAgentResults(string Title, string ResultsPage, IReadOnlyList<QuizAgentSession> Sessions);
