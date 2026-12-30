using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Feedback.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Feedback.Mcp;

// answer_feedback (SW-2070, D11): the agent's write path back to a deck's feedback, one entry per top-level comment
// id. A bulk tool: every entry is checked against one read of the deck's current feedback before any entry is
// written, and a refused entry reports why instead of throwing, so one bad id in a batch never stops the rest.
[McpServerToolType]
public sealed class AnswerFeedbackTool
{
    public const string NOT_ON_DECK = "not on this deck";

    public const string NOT_APPROVED = "not approved yet";

    public const string REJECTED = "rejected";

    [McpServerTool(Name = "answer_feedback")]
    [Description("Answer feedback the agent has already approved and acted on for a deck (SW-2070): one entry per top-level comment id. For each entry, posts reply as the agent's reply to that comment; changed: true additionally resolves it, the only way a comment becomes resolved; changed: false leaves it open with just the reply. Refuses an entry whose comment isn't a top-level comment on this deck, is still waiting for approval (\"not approved yet\") or was rejected (\"rejected\") -- it reports why instead of throwing, so other entries in the same call still apply. Returns one outcome per entry given, in order: applied (true or false) and, when false, reason. Needs edit access to the deck (404 \"Deck not found\" otherwise).")]
    public Task<CallToolResult> AnswerFeedback(
        FeedbackAgentAccess access,
        [Description("The deck's id.")] string deck,
        [Description("One entry per comment: comment (its id, from get_feedback), changed (true if this reply comes with a change that resolves the comment, false to just reply) and reply (the agent's short reply).")]
        IReadOnlyList<AnswerFeedbackEntry?> entries)
        => McpToolErrors.Run(async () => await RunAsync(access, deck, entries));

    private static async Task<AnswerFeedbackResult> RunAsync(FeedbackAgentAccess access, string deck, IReadOnlyList<AnswerFeedbackEntry?> entries)
    {
        var view = await access.GetAsync(deck);
        var threads = view.Slides.SelectMany(slide => slide.Threads).ToDictionary(thread => thread.Id, thread => thread, StringComparer.OrdinalIgnoreCase);

        var outcomes = new List<AnswerFeedbackOutcome>();
        var toApply = new List<AnswerFeedbackEntry>();
        foreach (var given in entries)
        {
            var entry = given ?? throw new BadRequestException("entries: must be a list of objects with comment, changed and reply");
            var reason = Refusal(threads, entry);
            if (reason == null)
            {
                toApply.Add(entry);
            }
            outcomes.Add(new AnswerFeedbackOutcome(entry.Comment, reason == null, reason));
        }

        foreach (var entry in toApply)
        {
            await access.AnswerAsync(deck, Guid.Parse(entry.Comment), entry.Reply, entry.Changed);
        }

        return new AnswerFeedbackResult(outcomes);
    }

    private static string? Refusal(IReadOnlyDictionary<string, FeedbackThreadView> threads, AnswerFeedbackEntry entry)
    {
        if (!threads.TryGetValue(entry.Comment, out var thread))
        {
            return NOT_ON_DECK;
        }
        return thread.ApprovalStatus switch
        {
            "pending" => NOT_APPROVED,
            "rejected" => REJECTED,
            _ => null,
        };
    }
}
