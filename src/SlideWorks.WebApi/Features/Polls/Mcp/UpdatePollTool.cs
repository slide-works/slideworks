using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Polls.Mcp;

[McpServerToolType]
public sealed class UpdatePollTool
{
    [McpServerTool(Name = PollSettingsCommands.UPDATE_TOOL, Idempotent = true)]
    [Description("Change the settings of a poll slide, or of a question slide (such as scales, ranking or points; only results, opens and limit, and on a guess slide answer), in a deck you can edit. Give only the settings to change; the others keep their value. The question and the options are the slide's slots (add_slide and update_slide); these are not. answers \"text\" or \"cloud\" is an open question: the slide's options must be empty, and the replies show as a list or a word cloud. limit gives each round a time limit, after which it closes by itself. Refused while a round of the poll is open (close it first), except a change of limit alone, which counts from the next opening. Returns every setting after the change: pick, max, results, correct, opens, answers and privacy, a guess's answer when it has one, and limit when there is one.")]
    public Task<CallToolResult> UpdatePoll(
        PollSettingsCommands commands,
        [Description("The deck's id.")] string deck,
        [Description("The slide's 1-based number, as get_deck gave it.")] int slide,
        [Description("\"one\" (a tap sends the answer) or \"upTo\" (the guest picks up to max options and then sends). Switching to \"one\" clears max.")] string? pick = null,
        [Description("With pick \"upTo\": how many options a guest may pick, 2 up to the number of options. Leave it out with pick \"one\".")] int? max = null,
        [Description("When the room sees the counts: \"live\", \"afterAnswer\" (each guest once they have answered) or \"afterClose\".")] string? results = null,
        [Description("The correct answer as a 1-based option number, or 0 to clear it. Guests never see it before the presenter shows the answer.")] int? correct = null,
        [Description("When the first round opens: \"onArrival\" (when the presenter reaches the slide) or \"manual\" (when the presenter presses Open).")] string? opens = null,
        [Description("\"choice\" (the option list), \"text\" (free answers shown as a list) or \"cloud\" (free answers shown as a word cloud). An open question has no options.")] string? answers = null,
        [Description("On a guess slide: the real number, from the slide's lowest to its highest; 0 counts. Guests never see it before the presenter shows the answer, and a changed one is hidden again until shown.")] int? answer = null,
        [Description("On a guess slide: true removes the real number. Don't give answer with it.")] bool? clear_answer = null,
        [Description("The time limit of a round in seconds, 5 to 600, or 0 for no limit.")] int? limit = null)
        => McpToolErrors.Run(() => commands.UpdateAsync(deck, slide, new PollSettingsChange(pick, max, results, correct, opens, answers, answer, clear_answer ?? false, limit)));
}
