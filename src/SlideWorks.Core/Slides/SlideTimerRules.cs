using System.Globalization;
using System.Text.Json;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.Core.Slides;

// The one place a timer argument is read, and the one list of slides that can hold a timer (SW-614 C1).
public static class SlideTimerRules
{
    private const string TIMER_LAYOUT = "timer";

    private const int MAX_MINUTES = 180;
    private const int MIN_SECONDS = 10;
    private const int MAX_SECONDS = 10800;
    private const int MIN_WARN_SECONDS = 5;
    private const int MAX_LABEL_LENGTH = 24;

    private static readonly string[] Fields = ["minutes", "seconds", "label", "start", "warn", "chime"];

    public static readonly IReadOnlyList<string> LAYOUTS =
    [
        "bullets", "two-column", "practice", "compare", "big-number", "image", "video", "table", "chart", "gantt",
        "numbered-cards", "rules", "cards", "links", "stack", "bars", "flow", "levels", "columns-list", "timeline",
        "loop", "code", TIMER_LAYOUT,
    ];

    // Reads the timer a tool was given. Left out and null both mean none. Every error is found at once, each starting
    // with path, which a batch item's caller sets to its own.
    public static SlideTimerReading Read(JsonElement? given, string path = "timer")
    {
        if (given is not { } value || value.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null)
        {
            return new SlideTimerReading(null, []);
        }

        var validation = new SlotValidation();
        if (value.ValueKind != JsonValueKind.Object)
        {
            validation.Fail(path, "must be an object such as {\"minutes\": 25, \"label\": \"Lab 1\"}, or null for none");
        }
        else if (!SlideValidator.IsValidUtf16(value))
        {
            validation.Fail(path, SlideValidator.NOT_UTF16);
        }
        else
        {
            var timer = ReadObject(value, path, validation);
            if (validation.ErrorCount == 0)
            {
                return new SlideTimerReading(timer, []);
            }
        }

        return new SlideTimerReading(null, validation.Errors);
    }

    // The text for a timer slide that has no timer, or null. The tools ask this; SlideValidator never does, so a
    // stored slide can still be checked and translated.
    public static string? Missing(string layout, SlideTimer? timer)
        => layout == TIMER_LAYOUT && timer is null
            ? "timer: a timer slide needs one, for example {\"minutes\": 5}"
            : null;

    // Whether a slide of this layout with these slots can hold a timer. The slots' text must be valid UTF-16.
    public static bool MayHold(LayoutDefinition definition, JsonElement slots) => Refusal(definition, slots) is null;

    // Refuses a timer on a slide that can't hold one. A slide without a timer is never refused here.
    public static void Check(LayoutDefinition definition, JsonElement slots, SlideTimer? timer, SlotValidation validation)
    {
        if (timer is null)
        {
            return;
        }

        if (Refusal(definition, slots) is { } refusal)
        {
            validation.Fail("timer", refusal);
        }
        else if (definition.Name == TIMER_LAYOUT && timer.Label is not null)
        {
            validation.Fail("timer.label", "a timer slide's headline is its label; leave label out");
        }
    }

    private static string? Refusal(LayoutDefinition definition, JsonElement slots)
    {
        var name = definition.Name;
        var cannot = $"a {name} slide can't hold one; use a layout with a headline at the top, or the timer layout";

        // A template's own layout can have a built-in's name. The timer layout is taken by name: a built-in always
        // wins it, as it does for quiz.
        if (name != TIMER_LAYOUT && !ReferenceEquals(LayoutCatalogue.Find(name), definition))
        {
            return cannot;
        }

        if (QuestionTypes.RunsRounds(name))
        {
            return $"a {name} slide has its own time limit; set poll.limit when you add it, or limit with update_poll";
        }

        return name switch
        {
            "word-cloud" => "a word-cloud slide has its own time limit; set its limit slot",
            "open-text" => "an open-text slide has its own time limit; set its limit slot",
            "quiz" => "a quiz slide has its own time limit; set quiz.limit",
            _ when HeadingRules.IsImageRight(name, slots) => "an image slide with position \"right\" has no room for one; use position \"below\" or another layout",
            _ => LAYOUTS.Contains(name) ? null : cannot,
        };
    }

    private static SlideTimer ReadObject(JsonElement value, string path, SlotValidation validation)
    {
        foreach (var name in value.EnumerateObject().Select(property => property.Name).Where(name => !Fields.Contains(name)))
        {
            validation.Fail($"{path}.{EchoText.Of(name)}", $"unknown field (known: {string.Join(", ", Fields)})");
        }

        var minutes = Whole(value, "minutes", MAX_MINUTES, path, validation);
        var seconds = Whole(value, "seconds", MAX_SECONDS, path, validation);
        int? length = null;
        if (minutes is { } m && seconds is { } s)
        {
            var total = (m * 60) + s;
            if (total is < MIN_SECONDS or > MAX_SECONDS)
            {
                validation.Fail(path, "must be 10 seconds to 3 hours; give minutes, seconds or both");
            }
            else
            {
                length = total;
            }
        }

        var label = ReadLabel(value, path, validation);
        var start = ReadStart(value, path, validation);
        var warn = ReadWarn(value, length, path, validation);
        var chime = ReadChime(value, path, validation);
        return new SlideTimer(length ?? 0, label, start, warn, chime);
    }

    // 0 when left out, null when refused.
    private static int? Whole(JsonElement value, string name, int maximum, string path, SlotValidation validation)
    {
        if (!ObjectSlot.IsPresent(value, name, out var given))
        {
            return 0;
        }

        if (WholeNumber(given, 0, maximum) is { } number)
        {
            return number;
        }

        validation.Fail($"{path}.{name}", string.Create(CultureInfo.InvariantCulture, $"must be a whole number from 0 to {maximum}"));
        return null;
    }

    private static int? WholeNumber(JsonElement given, int minimum, int maximum)
        => given.ValueKind == JsonValueKind.Number && given.TryGetDouble(out var number)
            && double.IsInteger(number) && number >= minimum && number <= maximum
                ? (int)number
                : null;

    // Trimmed, and null when blank. Its length is counted as a text slot counts it.
    private static string? ReadLabel(JsonElement value, string path, SlotValidation validation)
    {
        if (!ObjectSlot.IsPresent(value, "label", out var given))
        {
            return null;
        }

        if (given.ValueKind == JsonValueKind.String)
        {
            var label = given.GetString()!.Trim();
            if (label.All(c => char.IsWhiteSpace(c) || char.GetUnicodeCategory(c) == UnicodeCategory.Format))
            {
                return null;
            }

            // The UTF-16 length is checked first, so a huge text is never walked to count its characters.
            if (label.Length <= MAX_LABEL_LENGTH * TextSlot.UTF16_UNITS_PER_CHARACTER
                && !label.Any(c => c is '\u2028' or '\u2029' || char.IsControl(c))
                && TextSlot.Length(label) <= MAX_LABEL_LENGTH)
            {
                return label;
            }
        }

        validation.Fail($"{path}.label", "at most 24 characters, on one line");
        return null;
    }

    private static SlideTimerStart ReadStart(JsonElement value, string path, SlotValidation validation)
    {
        if (!ObjectSlot.IsPresent(value, "start", out var given))
        {
            return SlideTimerStart.OnArrival;
        }

        var word = given.ValueKind == JsonValueKind.String ? given.GetString() : null;
        if (word is not ("onArrival" or "manual"))
        {
            validation.Fail($"{path}.start", "must be \"onArrival\" or \"manual\"");
        }

        return word == "manual" ? SlideTimerStart.Manual : SlideTimerStart.OnArrival;
    }

    // With no length (it was refused) only the lower end can be checked.
    private static int? ReadWarn(JsonElement value, int? length, string path, SlotValidation validation)
    {
        if (!ObjectSlot.IsPresent(value, "warn", out var given))
        {
            return null;
        }

        var warn = WholeNumber(given, MIN_WARN_SECONDS, length ?? MAX_SECONDS);
        if (warn is null)
        {
            validation.Fail($"{path}.warn", "must be whole seconds, from 5 to the timer's length");
        }

        return warn;
    }

    private static bool ReadChime(JsonElement value, string path, SlotValidation validation)
    {
        if (!ObjectSlot.IsPresent(value, "chime", out var given))
        {
            return false;
        }

        if (given.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        {
            validation.Fail($"{path}.chime", "must be true or false");
        }

        return given.ValueKind == JsonValueKind.True;
    }
}
