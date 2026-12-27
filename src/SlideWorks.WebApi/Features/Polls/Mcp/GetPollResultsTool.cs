using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Polls.Mcp;

[McpServerToolType]
public sealed class GetPollResultsTool
{
    [McpServerTool(Name = "get_poll_results", ReadOnly = true)]
    [Description("Read a poll or quiz slide's results in a deck you can edit: its question and its current options, and for each time the deck went live, the rounds that were opened. Each round gives its number, the option texts it ran with (a closed round keeps its own, so rewording or removing options later never relabels it), how many answered, how many had joined (when it closed, or now for a round still open), the response rate (answered over joined, 0 to 1: capped at 1 when guests left after answering, with answered and joined left as counted) and the count for each of that round's options, in its options' order. Each round has open: true while it is still open, and then its answered, joined, rate and counts are live and may still change; a closed round's are final. Totals only: never who picked what. A round of a question (scales, ranking, points, grid, guess or pin) also has its type, its settings (what it ran with) and results, with its texts as options and counts empty: scales give each statement's average and how many chose each step (counts run from the scale's lowest step), ranking each item's average place, the order (best first) and any run-off, points each option's average and total and the order (most first). order and winner are 0-based positions in options. A grid gives each idea's average place (x from the left and y from the bottom, 0 to 1000, null when nobody placed it); the single places aren't given. A guess gives bins (how many guessed from one number to another) and the middle guess; its options are empty, and the real number is not part of the results. A pin gives dots, each [x, y, count] (x from the left and y from the top of the picture, 0 to 1000, nearby pins counted together), and the busiest of nine parts of the picture with its count; its options are empty. A quiz slide (layout quiz in get_deck: one slide holding every question, which the presenter runs and the audience answers on their phones under a name, for points) answers differently: title, resultsPage and sessions, oldest first. A talk that played the quiz has one session with its last run in which a question closed; a talk that didn't has none, so an empty sessions list means no result yet. Each session has startedAt, scoring (speed: up to 1,000 points for a right answer, falling to 0 at the question's time limit; accuracy: 1,000 points for a right answer, and less total time places higher among equal points), leaderboard (every player, best first: place, name, points and timeMs, the total answering time, where a question left unanswered counts its whole limit; equal places are shared, so 1, 1, 3) and questions (those that have closed, each with its number in the quiz, question, options as asked, answered and counts, one per option in order). A wrong or missing answer scores nothing. Never who picked what, and not which option was right: people who can present the deck see both at resultsPage, signed in.")]
    public Task<CallToolResult> GetPollResults(
        PollResultsReader results,
        [Description("The deck's id.")] string deck,
        [Description("The poll or quiz slide's 1-based number, as get_deck gave it.")] int slide)
        => McpToolErrors.Run(() => results.ReadAsync(deck, slide));
}
