using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// Reads the slots of a question's layout.
internal static class QuestionSlots
{
    public static IReadOnlyList<string> Texts(JsonElement slots, string name)
        => slots.GetProperty(name).EnumerateArray().Select(text => text.GetString() ?? "").ToList();

    // An optional text slot, or null when the slide has none.
    public static string? Text(JsonElement slots, string name)
        => slots.TryGetProperty(name, out var value) ? value.GetString() : null;

    // An optional whole-number slot, or the layout's default. NumberSlot accepts a whole number written as 10.0 or 1e1,
    // which GetInt32 would refuse to read.
    public static int Whole(JsonElement slots, string name, int fallback)
        => slots.TryGetProperty(name, out _) ? Whole(slots, name) : fallback;

    // A whole-number slot every slide of its layout has.
    public static int Whole(JsonElement slots, string name) => (int)slots.GetProperty(name).GetDouble();
}
