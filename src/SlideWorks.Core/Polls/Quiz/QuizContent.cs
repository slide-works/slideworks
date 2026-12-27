using System.Text.Json;

namespace SlideWorks.Core.Polls.Quiz;

// What a quiz slide's slots say (C4): its title and questions. Expects the slots of a quiz layout that passed validation.
public sealed record QuizContent(string Title, IReadOnlyList<QuizQuestion> Questions)
{
    public const string LAYOUT = "quiz";

    private const string TRUE_FALSE = "true-false";

    public static QuizContent Of(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        var root = slots.RootElement;
        return new QuizContent(
            root.GetProperty("title").GetString() ?? "",
            root.GetProperty("questions").EnumerateArray().Select(QuestionOf).ToList());
    }

    // The title of any slots, or null where they have none that is text: unlike Of, they need not have passed validation.
    public static string? TitleOf(JsonElement slots)
        => slots.ValueKind == JsonValueKind.Object && slots.TryGetProperty("title", out var title) && title.ValueKind == JsonValueKind.String
            ? title.GetString()
            : null;

    private static QuizQuestion QuestionOf(JsonElement slot)
    {
        var trueFalse = slot.TryGetProperty("kind", out var kind) && kind.GetString() == TRUE_FALSE;
        IReadOnlyList<string> options = trueFalse
            ? ["", ""]
            : slot.GetProperty("options").EnumerateArray().Select(o => o.GetString() ?? "").ToList();
        return new QuizQuestion(
            slot.GetProperty("question").GetString() ?? "",
            trueFalse ? QuizQuestionKind.TrueFalse : QuizQuestionKind.Pick,
            options,
            slot.TryGetProperty("leaderboard", out var leaderboard) && leaderboard.ValueKind == JsonValueKind.True);
    }
}
