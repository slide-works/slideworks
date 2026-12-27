using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// The quiz object on add_slide, add_slides and update_slide (C6): read from the tool's JSON, merged over the settings the
// slide has and checked against the questions in its slots. A refusal names the field and says what is allowed. None of
// them quotes a correct answer.
public static partial class QuizDrafts
{
    private const string FIELD = "quiz";
    private const int SPEED_SECONDS = 20;
    private const int ACCURACY_SECONDS = 60;

    private const string CORRECT = "quiz.correct";
    private const int MAX_QUESTIONS = 20;
    private const int MAX_ECHO = 40;
    private const string NOT_AN_OBJECT = "an object of scoring, limit, opens and correct";
    private const string ONLY_ON_A_QUIZ_REASON = "only on a quiz slide";
    private const string CORRECT_AGAIN_REASON = "send it again when the questions change";

    public const string ONLY_ON_A_QUIZ = $"{FIELD}: {ONLY_ON_A_QUIZ_REASON}";

    // open_poll and close_poll, then update_poll and add_poll_option, on a quiz slide.
    public static string RunByPresenter(int slide) => $"slide: slide {slide} is a quiz; the presenter runs it";

    public static string ChangedByUpdateSlide(int slide) => $"slide: slide {slide} is a quiz; change it with update_slide";

    // The settings a new slide is stored with, or null when its layout isn't quiz. The slots have passed validation. Every
    // mistake in the quiz object is in one refusal, as the slots validator lists a slide's.
    public static QuizSettings? ForNewSlide(string layout, JsonElement slots, JsonElement? quiz)
    {
        if (layout != QuizContent.LAYOUT)
        {
            return Given(quiz) ? throw new BadRequestException(ONLY_ON_A_QUIZ) : null;
        }

        var errors = new SlotValidation();
        var given = Read(quiz, errors);
        return Merge(null, given, QuizContent.Of(slots.GetRawText()), questionsChanged: false, errors);
    }

    // The refusal of a slide whose slots failed: their errors, then the quiz object's, up to the validator's 20 in all.
    // was is the layout the slide has, null for a new one: only a slide that isn't a quiz yet must be sent correct. The
    // answers are checked against as much of the questions as the slots let be read.
    public static string WithSlotErrors(string? was, string layout, JsonElement slots, JsonElement? quiz, IReadOnlyList<string> slotErrors)
    {
        var errors = new SlotValidation();
        if (layout != QuizContent.LAYOUT)
        {
            if (Given(quiz))
            {
                errors.Fail(FIELD, ONLY_ON_A_QUIZ_REASON);
            }
        }
        else if (Given(quiz) && quiz!.Value.ValueKind != JsonValueKind.Object)
        {
            errors.Fail(FIELD, NOT_AN_OBJECT);
        }
        else
        {
            var given = Read(quiz, errors);
            var options = OptionCounts(slots);
            if (options.Count > 0)
            {
                if (given.Correct is { } sent)
                {
                    CheckCorrect(sent, options, errors);
                }
                else if (was != QuizContent.LAYOUT)
                {
                    errors.Fail(CORRECT, Expected(options.Count));
                }
            }
        }

        // A list that is already full says how many more there are itself.
        if (slotErrors.Count > SlotValidation.MAX_ERRORS)
        {
            return string.Join("; ", slotErrors);
        }

        var all = slotErrors.Concat(errors.Errors).ToList();
        var more = all.Count - SlotValidation.MAX_ERRORS;
        return string.Join("; ", more > 0 ? [.. all.Take(SlotValidation.MAX_ERRORS), $"…and {more} more"] : all);
    }

    // A correct answer written into the slots is only an unknown field there: the refusal also says where it goes.
    public static IReadOnlyList<string> SayWhereCorrectGoes(IReadOnlyList<string> slotErrors)
        => slotErrors.Select(error => MisplacedCorrect().IsMatch(error)
            ? $"{error}; correct answers never go in slots: send them in the quiz argument, as quiz.correct"
            : error).ToList();

    // Whether the tool was sent a quiz object: a JSON null is the same as leaving it out.
    public static bool Given(JsonElement? quiz)
        => quiz is { ValueKind: not (JsonValueKind.Null or JsonValueKind.Undefined) };

    // What the quiz object gives, each field checked on its own and its mistakes added to errors. Correct is checked
    // against the questions by Merge. A value that isn't an object is refused at once: it has no fields to check.
    public static QuizGiven Read(JsonElement? quiz, SlotValidation errors)
    {
        var read = new QuizGiven(null, null, null, null);
        if (!Given(quiz))
        {
            return read;
        }

        var given = quiz!.Value;
        if (given.ValueKind != JsonValueKind.Object)
        {
            throw new BadRequestException($"{FIELD}: {NOT_AN_OBJECT}");
        }

        foreach (var property in given.EnumerateObject().Where(p => p.Value.ValueKind != JsonValueKind.Null))
        {
            switch (property.Name)
            {
                case "scoring":
                    read = read with { Scoring = Scoring(property.Value, errors) };
                    break;
                case "limit":
                    read = read with { Limit = Limit(property.Value, errors) };
                    break;
                case "opens":
                    read = read with { Opens = Opens(property.Value, errors) };
                    break;
                case "correct":
                    read = read with { Correct = property.Value };
                    break;
                default:
                    errors.Fail($"{FIELD}.{property.Name[..Math.Min(property.Name.Length, MAX_ECHO)]}", "unknown field; give scoring, limit, opens or correct");
                    break;
            }
        }

        return read;
    }

    // What was given over what the slide has, or over a new slide's defaults when it has no settings (null): speed, 20 s
    // for speed and 60 s for accuracy, on arrival. There is no default for the correct answers. Refuses with everything in
    // errors, those Read added and those of the answers.
    public static QuizSettings Merge(QuizSettings? current, QuizGiven given, QuizContent content, bool questionsChanged, SlotValidation errors)
    {
        IReadOnlyList<int> correct = [];
        if (given.Correct is { } sent)
        {
            correct = CheckCorrect(sent, content.Questions.Select(q => (int?)q.Options.Count).ToList(), errors);
        }
        else if (questionsChanged)
        {
            errors.Fail(CORRECT, CORRECT_AGAIN_REASON);
        }
        else if (current is not null && current.Fits(content))
        {
            correct = current.Correct;
        }
        else
        {
            errors.Fail(CORRECT, Expected(content.Questions.Count));
        }

        if (errors.ErrorCount > 0)
        {
            throw new BadRequestException(string.Join("; ", errors.Errors));
        }

        var scoring = given.Scoring ?? current?.Scoring ?? QuizScoringMode.Speed;
        var limit = given.Limit ?? current?.Limit ?? (scoring == QuizScoringMode.Accuracy ? ACCURACY_SECONDS : SPEED_SECONDS);
        return new QuizSettings(scoring, limit, given.Opens ?? current?.Opens ?? PollOpens.OnArrival, correct);
    }

    // The answers given as numbers, checked against each question's option count (null where the slots don't tell it).
    private static List<int> CheckCorrect(JsonElement sent, IReadOnlyList<int?> options, SlotValidation errors)
    {
        var correct = new List<int>();
        if (sent.ValueKind != JsonValueKind.Array || sent.GetArrayLength() != options.Count)
        {
            errors.Fail(CORRECT, Expected(options.Count));
            return correct;
        }

        foreach (var (value, index) in sent.EnumerateArray().Select((value, index) => (value, index)))
        {
            var count = options[index];
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var option) && option >= 1 && (count is null || option <= count))
            {
                correct.Add(option);
            }
            else if (count is not null)
            {
                errors.Fail($"{CORRECT}[{index}]", $"must be 1 to {count}");
            }
        }

        return correct;
    }

    // Each question's number of options as far as slots that failed validation say it (null where they don't), or empty
    // when they don't list 1 to 20 questions.
    private static List<int?> OptionCounts(JsonElement slots)
    {
        if (slots.ValueKind != JsonValueKind.Object || !slots.TryGetProperty("questions", out var questions)
            || questions.ValueKind != JsonValueKind.Array || questions.GetArrayLength() is < 1 or > MAX_QUESTIONS)
        {
            return [];
        }

        return questions.EnumerateArray().Select(OptionCount).ToList();
    }

    private static int? OptionCount(JsonElement question)
    {
        if (question.ValueKind != JsonValueKind.Object)
        {
            return null;
        }

        if (question.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.ValueEquals("true-false"))
        {
            return 2;
        }

        return question.TryGetProperty("options", out var options) && options.ValueKind == JsonValueKind.Array
            && options.GetArrayLength() is >= 2 and <= 4
                ? options.GetArrayLength()
                : null;
    }

    private static string Expected(int questions) => $"expected {questions} numbers, one per question";

    private static QuizScoringMode? Scoring(JsonElement value, SlotValidation errors)
    {
        switch (Text(value))
        {
            case "speed":
                return QuizScoringMode.Speed;
            case "accuracy":
                return QuizScoringMode.Accuracy;
            default:
                errors.Fail($"{FIELD}.scoring", "must be one of 'speed', 'accuracy'");
                return null;
        }
    }

    private static PollOpens? Opens(JsonElement value, SlotValidation errors)
    {
        switch (Text(value))
        {
            case "onArrival":
                return PollOpens.OnArrival;
            case "manual":
                return PollOpens.Manual;
            default:
                errors.Fail($"{FIELD}.opens", "must be one of 'onArrival', 'manual'");
                return null;
        }
    }

    private static string? Text(JsonElement value) => value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static int? Limit(JsonElement value, SlotValidation errors)
    {
        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var seconds)
            && seconds is >= PollSettingsRules.MIN_LIMIT_SECONDS and <= PollSettingsRules.MAX_LIMIT_SECONDS)
        {
            return seconds;
        }

        errors.Fail($"{FIELD}.limit", $"must be {PollSettingsRules.MIN_LIMIT_SECONDS} to {PollSettingsRules.MAX_LIMIT_SECONDS} seconds");
        return null;
    }

    [GeneratedRegex(@"^quiz(\.questions\[\d+\])?\.correct: unknown field$")]
    private static partial Regex MisplacedCorrect();
}
