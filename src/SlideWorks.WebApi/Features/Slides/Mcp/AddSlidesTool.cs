using System.ComponentModel;
using System.Text.Json;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Slides.Mcp;

// A batch of slides in the order given. One that does not fit is reported and left out; the others are stored.
[McpServerToolType]
public sealed class AddSlidesTool
{
    [McpServerTool(Name = SlideCommands.ADD_MANY_TOOL)]
    [Description("Add several slides to a deck you own, in the order given. Each entry is a layout, its slots, and optionally part, notes, deep_dive, surface, poll, quiz and timer, as add_slide takes them. timer puts a countdown on a slide with a headline at the top, such as {\"minutes\": 25, \"label\": \"Lab 1\"}. A quiz entry needs quiz with its correct answers, one per question and counted from 1: {\"layout\": \"quiz\", \"slots\": {...}, \"quiz\": {\"correct\": [2, 1]}}. A poll entry can carry its settings, including answers text or cloud, so the poll is complete when this returns; a question slide (such as scales) takes only results and opens, and a guess slide also answer, its real number, a whole number from lowest to highest that guests see only once it is shown. Either takes limit too (5 to 600 seconds), which closes each round by itself when the time runs out. A slide that cannot render is reported and left out: it does not move the others and it does not take a number. The slides that fit are stored together at one position. Returns each slide's fit, and for each stored slide its number, steps, revision, url and warnings.")]
    public Task<CallToolResult> AddSlides(
        SlideCommands commands,
        [Description("The deck's id.")] string deck,
        [Description("The slides, in the order to add them.")] JsonElement slides,
        [Description("Where the first stored slide goes: a slide number, or \"end\". Leave it out for the end. A number past the end is refused and nothing is stored.")] JsonElement? position = null)
        => McpToolErrors.Run(() => commands.AddManyAsync(deck, Read(slides), PositionOf(position)));

    private static int? PositionOf(JsonElement? position)
    {
        if (position is null || position.Value.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null)
        {
            return null;
        }

        if (position.Value.ValueKind == JsonValueKind.String && position.Value.GetString() == "end")
        {
            return null;
        }

        if (position.Value.ValueKind == JsonValueKind.Number && position.Value.TryGetInt32(out var number))
        {
            return number;
        }

        throw new BadRequestException("position: a slide number, or \"end\"");
    }

    private static List<SlideDraft?> Read(JsonElement slides)
    {
        if (slides.ValueKind != JsonValueKind.Array)
        {
            throw new BadRequestException("slides: a list");
        }

        var list = new List<SlideDraft?>();
        foreach (var item in slides.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object)
            {
                list.Add(null);
                continue;
            }

            var layout = item.TryGetProperty("layout", out var layoutValue) && layoutValue.ValueKind == JsonValueKind.String
                ? layoutValue.GetString()!
                : "";
            var slots = item.TryGetProperty("slots", out var slotsValue) ? slotsValue : default;
            int? part = item.TryGetProperty("part", out var partValue) && partValue.TryGetInt32(out var partNumber) ? partNumber : null;
            string? notes = item.TryGetProperty("notes", out var notesValue) && notesValue.ValueKind == JsonValueKind.String
                ? notesValue.GetString()
                : null;
            bool? deepDive = item.TryGetProperty("deep_dive", out var deepValue) && deepValue.ValueKind is JsonValueKind.True or JsonValueKind.False
                ? deepValue.GetBoolean()
                : null;
            string? surface = item.TryGetProperty("surface", out var surfaceValue) && surfaceValue.ValueKind == JsonValueKind.String
                ? surfaceValue.GetString()
                : null;
            JsonElement? poll = item.TryGetProperty("poll", out var pollValue) && pollValue.ValueKind != JsonValueKind.Null
                ? pollValue
                : null;
            JsonElement? quiz = item.TryGetProperty("quiz", out var quizValue) && quizValue.ValueKind != JsonValueKind.Null
                ? quizValue
                : null;
            JsonElement? timer = item.TryGetProperty("timer", out var timerValue) && timerValue.ValueKind != JsonValueKind.Null
                ? timerValue
                : null;
            list.Add(new SlideDraft(layout, slots, part, notes, deepDive, surface, poll, quiz, timer));
        }

        return list;
    }
}
