using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Polls;

// The poll object on add_slide and add_slides: the settings a poll slide is born with, so it is complete in that one call.
public static class PollDrafts
{
    public static PollSettings Settings(JsonElement poll, int optionCount)
    {
        if (poll.ValueKind != JsonValueKind.Object)
        {
            throw new BadRequestException("poll: an object of pick, max, correct, results, opens and answers");
        }

        string? pick = null;
        string? results = null;
        string? opens = null;
        string? answers = null;
        int? max = null;
        int? correct = null;
        int? limit = null;
        foreach (var property in poll.EnumerateObject())
        {
            switch (property.Name)
            {
                case "pick":
                    pick = Text(property);
                    break;
                case "results":
                    results = Text(property);
                    break;
                case "opens":
                    opens = Text(property);
                    break;
                case "answers":
                    answers = Text(property);
                    break;
                case "max":
                    max = Whole(property);
                    break;
                case "correct":
                    correct = Whole(property);
                    break;
                case "limit":
                    limit = Limit(property);
                    break;
                case "answer":
                    throw new BadRequestException("answer: only on a guess slide");
                default:
                    throw new BadRequestException($"poll.{property.Name}: unknown field");
            }
        }

        return PollSettingsCommands.Merge(PollSettings.Default, new PollSettingsChange(pick, max, results, correct, opens, answers, Limit: limit), optionCount);
    }

    // The settings a question slide is born with (SW-10 C4): its type's default results, opening on arrival. Its poll object
    // may give results, opens and limit, and a guess's its real number (C6), checked against the range in slots.
    public static PollSettings QuestionSettings(JsonElement? poll, IQuestionType type, JsonElement slots)
    {
        var fresh = PollSettings.Default with { Results = type.DefaultResults };
        if (poll is not { } given)
        {
            return fresh;
        }

        var ask = type.Ask(slots);
        if (given.ValueKind != JsonValueKind.Object)
        {
            throw new BadRequestException(ask is QuestionAsk.Guess ? "poll: an object of results, opens and answer" : "poll: an object of results and opens");
        }

        string? results = null;
        string? opens = null;
        int? answer = null;
        int? limit = null;
        foreach (var property in given.EnumerateObject())
        {
            switch (property.Name)
            {
                case "results":
                    results = Text(property);
                    break;
                case "opens":
                    opens = Text(property);
                    break;
                case "limit":
                    limit = Limit(property);
                    break;
                case "pick" or "max" or "correct" or "answers":
                    throw new BadRequestException($"poll.{property.Name}: only on a poll slide");
                case "answer" when ask is QuestionAsk.Guess:
                    answer = Whole(property);
                    break;
                case "answer":
                    throw new BadRequestException("answer: only on a guess slide");
                default:
                    throw new BadRequestException($"poll.{property.Name}: unknown field");
            }
        }

        return PollSettingsCommands.MergeQuestion(fresh, new PollSettingsChange(null, null, results, null, opens, Answer: answer, Limit: limit), ask);
    }

    // How many options the slots carry. An open question sends an empty list.
    public static int OptionCount(JsonElement slots)
        => slots.ValueKind == JsonValueKind.Object && slots.TryGetProperty("options", out var options) && options.ValueKind == JsonValueKind.Array
            ? options.GetArrayLength()
            : 0;

    private static string Text(JsonProperty property)
        => property.Value.ValueKind == JsonValueKind.String
            ? property.Value.GetString()!
            : throw new BadRequestException($"poll.{property.Name}: must be text");

    // A new slide has no limit to remove, so 0 is refused like any other value outside the range.
    private static int Limit(JsonProperty property)
        => property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetInt32(out var seconds)
            && seconds is >= PollSettingsRules.MIN_LIMIT_SECONDS and <= PollSettingsRules.MAX_LIMIT_SECONDS
            ? seconds
            : throw new BadRequestException($"poll.limit: must be {PollSettingsRules.MIN_LIMIT_SECONDS} to {PollSettingsRules.MAX_LIMIT_SECONDS} seconds");

    // TryGetInt32 throws on anything but a number, so a quoted "2" is checked for its kind first and refused like any other
    // value that is not a whole number.
    private static int Whole(JsonProperty property)
        => property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetInt32(out var number)
            ? number
            : throw new BadRequestException($"poll.{property.Name}: must be a whole number");
}
