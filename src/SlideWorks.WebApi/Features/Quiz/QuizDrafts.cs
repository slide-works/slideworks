using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Quiz;

// The quiz object on add_slide, add_slides and update_slide (C6): read from the tool's JSON, merged over the settings the
// slide has and checked against the questions in its slots. A refusal names the field and says what is allowed. None of
// them quotes a correct answer.
public static class QuizDrafts
{
    private const string FIELD = "quiz";
    private const int SPEED_SECONDS = 20;
    private const int ACCURACY_SECONDS = 60;

    public const string ONLY_ON_A_QUIZ = "quiz: only on a quiz slide";

    public const string CORRECT_AGAIN = "quiz.correct: send it again when the questions change";

    // open_poll and close_poll, then update_poll and add_poll_option, on a quiz slide.
    public static string RunByPresenter(int slide) => $"slide: slide {slide} is a quiz; the presenter runs it";

    public static string ChangedByUpdateSlide(int slide) => $"slide: slide {slide} is a quiz; change it with update_slide";

    // The settings a new slide is stored with, or null when its layout isn't quiz. The slots have passed validation.
    public static QuizSettings? ForNewSlide(string layout, JsonElement slots, JsonElement? quiz)
    {
        if (layout == QuizContent.LAYOUT)
        {
            return Merge(null, Read(quiz), QuizContent.Of(slots.GetRawText()));
        }

        return Given(quiz) ? throw new BadRequestException(ONLY_ON_A_QUIZ) : null;
    }

    // Whether the tool was sent a quiz object: a JSON null is the same as leaving it out.
    public static bool Given(JsonElement? quiz)
        => quiz is { ValueKind: not (JsonValueKind.Null or JsonValueKind.Undefined) };

    // What the quiz object gives, each field checked on its own. Correct is checked by Merge, against the questions.
    public static QuizGiven Read(JsonElement? quiz)
    {
        if (!Given(quiz))
        {
            return new QuizGiven(null, null, null, null);
        }

        var given = quiz!.Value;
        if (given.ValueKind != JsonValueKind.Object)
        {
            throw new BadRequestException($"{FIELD}: an object of scoring, limit, opens and correct");
        }

        var read = new QuizGiven(null, null, null, null);
        foreach (var property in given.EnumerateObject().Where(p => p.Value.ValueKind != JsonValueKind.Null))
        {
            read = property.Name switch
            {
                "scoring" => read with { Scoring = Scoring(property.Value) },
                "limit" => read with { Limit = Limit(property.Value) },
                "opens" => read with { Opens = Opens(property.Value) },
                "correct" => read with { Correct = property.Value },
                _ => throw new BadRequestException($"{FIELD}.{property.Name}: unknown field; give scoring, limit, opens or correct"),
            };
        }

        return read;
    }

    // What was given over what the slide has, or over a new slide's defaults when it has no settings (null): speed, 20 s
    // for speed and 60 s for accuracy, on arrival. There is no default for the correct answers.
    public static QuizSettings Merge(QuizSettings? current, QuizGiven given, QuizContent content)
    {
        var scoring = given.Scoring ?? current?.Scoring ?? QuizScoringMode.Speed;
        var limit = given.Limit ?? current?.Limit ?? (scoring == QuizScoringMode.Accuracy ? ACCURACY_SECONDS : SPEED_SECONDS);
        var opens = given.Opens ?? current?.Opens ?? PollOpens.OnArrival;
        var correct = given.Correct is { } sent ? Correct(sent, content) : Kept(current, content);
        return new QuizSettings(scoring, limit, opens, correct);
    }

    private static IReadOnlyList<int> Kept(QuizSettings? current, QuizContent content)
        => current is not null && current.Fits(content) ? current.Correct : throw Expected(content);

    private static IReadOnlyList<int> Correct(JsonElement sent, QuizContent content)
    {
        if (sent.ValueKind != JsonValueKind.Array || sent.GetArrayLength() != content.Questions.Count)
        {
            throw Expected(content);
        }

        return sent.EnumerateArray().Select((value, index) =>
        {
            var options = content.Questions[index].Options.Count;
            return value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var option) && option >= 1 && option <= options
                ? option
                : throw new BadRequestException($"{FIELD}.correct[{index}]: must be 1 to {options}");
        }).ToList();
    }

    private static BadRequestException Expected(QuizContent content)
        => new($"{FIELD}.correct: expected {content.Questions.Count} numbers, one per question");

    private static QuizScoringMode Scoring(JsonElement value) => Text(value) switch
    {
        "speed" => QuizScoringMode.Speed,
        "accuracy" => QuizScoringMode.Accuracy,
        _ => throw new BadRequestException($"{FIELD}.scoring: must be one of 'speed', 'accuracy'"),
    };

    private static PollOpens Opens(JsonElement value) => Text(value) switch
    {
        "onArrival" => PollOpens.OnArrival,
        "manual" => PollOpens.Manual,
        _ => throw new BadRequestException($"{FIELD}.opens: must be one of 'onArrival', 'manual'"),
    };

    private static string? Text(JsonElement value) => value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static int Limit(JsonElement value)
        => value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var seconds)
            && seconds is >= PollSettingsRules.MIN_LIMIT_SECONDS and <= PollSettingsRules.MAX_LIMIT_SECONDS
                ? seconds
                : throw new BadRequestException($"{FIELD}.limit: must be {PollSettingsRules.MIN_LIMIT_SECONDS} to {PollSettingsRules.MAX_LIMIT_SECONDS} seconds");
}
