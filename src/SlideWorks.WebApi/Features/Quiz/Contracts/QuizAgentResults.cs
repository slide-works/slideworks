using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// What get_poll_results returns for a quiz slide (C14): for each talk that played it, oldest first, the leaderboard and each
// question's totals. ResultsPage is where the people who can present see who picked what, which this never holds. QuickPolls
// holds the kept quick polls asked on the slide before it was a quiz, left off when there are none (SW-619 C10).
public sealed record QuizAgentResults(string Title, string ResultsPage, IReadOnlyList<QuizAgentSession> Sessions,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<QuickPollResult>? QuickPolls = null);
