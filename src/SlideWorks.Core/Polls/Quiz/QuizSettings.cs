using System.Text.Json;

namespace SlideWorks.Core.Polls.Quiz;

// A quiz slide's settings (C5, C6), stored as JSON on its Poll row and never in slots, because slots go to every viewer and
// the correct answers must not. Limit is the seconds of each question. Correct is one 1-based option number per question.
public sealed record QuizSettings(QuizScoringMode Scoring, int Limit, PollOpens Opens, IReadOnlyList<int> Correct)
{
    private static readonly JsonSerializerOptions Strict = new(JsonSerializerOptions.Web)
    {
        RespectRequiredConstructorParameters = true,
        RespectNullableAnnotations = true,
    };

    public string ToJson() => JsonSerializer.Serialize(this, Strict);

    // The settings in a stored column, or null when it can't be read: not JSON, a member missing, or a value no write makes.
    public static QuizSettings? Read(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<QuizSettings>(json, Strict) is { } read
                && Enum.IsDefined(read.Scoring)
                && Enum.IsDefined(read.Opens)
                && read.Limit is >= PollSettingsRules.MIN_LIMIT_SECONDS and <= PollSettingsRules.MAX_LIMIT_SECONDS
                    ? read
                    : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    // Whether there is one correct answer for each of the questions, and each is one of its question's options.
    public bool Fits(QuizContent content)
        => Correct.Count == content.Questions.Count
            && Correct.Select((correct, question) => correct >= 1 && correct <= content.Questions[question].Options.Count).All(fits => fits);
}
