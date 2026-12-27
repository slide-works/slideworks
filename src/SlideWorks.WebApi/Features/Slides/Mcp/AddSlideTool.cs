using System.ComponentModel;
using System.Text.Json;
using System.Text.Json.Nodes;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Slides.Mcp;

// surface comes in as raw JSON so that a value that is not text gets the validator's refusal, as update_slide's does.
[McpServerToolType]
public sealed class AddSlideTool
{
    [McpServerTool(Name = SlideCommands.ADD_TOOL)]
    [Description("Add a slide to a deck you own. Pick a layout (list_layouts gives each one's slots) and fill its slots with plain text: no Markdown or HTML. A slide that can't render is refused with an error naming the field, such as \"practice.do[2].text: required\". On a poll slide, poll sets pick, max, correct, results, opens and answers (choice, text or cloud) in the same call; on a question slide (such as scales, ranking or points), only results and opens, and on a guess slide answer, its real number. On either, limit (5 to 600 seconds) closes each round by itself when the time runs out. A quiz slide needs quiz, with the correct answers, which never go in slots: for two questions, quiz {\"correct\": [2, 1]}. Returns the slide's number, its steps, its revision, its url and warnings: a layout outside the deck's template is kept and still renders, with a warning, so consider another layout. A poll slide also returns its stored poll settings and a quiz slide its stored quiz settings.")]
    public Task<CallToolResult> AddSlide(
        SlideCommands commands,
        [Description("The deck's id.")] string deck,
        [Description("The layout's name, as list_layouts names it. list_layouts with the deck's template gives the layouts it allows.")] string layout,
        [Description("The layout's slots as a JSON object.")] JsonObject slots,
        [Description("The 1-based part this slide belongs to, or leave it out for none.")] int? part = null,
        [Description("The 1-based number the new slide takes; later slides move down. Leave it out to add the slide at the end.")] int? position = null,
        [Description("Speaker notes. Viewers never see them. Notes are plain text with two marks: **bold** for cues such as **Say:**, and a line that starts with '- ' for a list item. Nothing else is formatted.")] string? notes = null,
        [Description("true marks the slide as a deep dive: it shows the deep-dive mark, a divider that lists its part's deep dives lists it, and its notes read with a prefix telling the speaker to skip it if short of time. Leave it out for an ordinary slide.")] bool? deep_dive = null,
        [Description("\"light\" or \"dark\", for a layout whose surface is 'either' (list_layouts says which). Leave it out for the layout's own surface. A surface the layout cannot take is refused.")] JsonElement? surface = null,
        [Description("On a poll slide: {pick?, max?, correct?, results?, opens?, answers?, limit?}; on a question slide: {results?, opens?, limit?}, and on a guess slide answer? too, a whole number from lowest to highest that guests see only once it is shown. answers is \"choice\" (the default), \"text\" or \"cloud\". An open question (text or cloud) has an empty options list. Leave it out and the poll starts as pick one, results live, opens on arrival.")] JsonElement? poll = null,
        [Description("On a quiz slide: {scoring?, limit?, opens?, correct}. correct is required: one number per question, in order, the right option counted from 1 (on true-false, 1 is True and 2 is False). scoring is \"speed\" (the default) or \"accuracy\"; limit is each question's time, 5 to 600 seconds (default 20 for speed, 60 for accuracy); opens is \"onArrival\" (the default) or \"manual\". Example: {\"scoring\": \"accuracy\", \"correct\": [2, 1]}.")] JsonElement? quiz = null)
        => McpToolErrors.Run(() => commands.AddAsync(new AddSlideRequest(deck, layout, JsonSerializer.SerializeToElement(slots), part, position, notes, deep_dive, SlideChecks.SurfaceWord(surface), poll, quiz)));
}
