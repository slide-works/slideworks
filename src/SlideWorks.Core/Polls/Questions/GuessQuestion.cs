using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// Guess the number: a guest types one whole number, and the room sees how the guesses spread.
public sealed class GuessQuestion : IQuestionType
{
    public const string LAYOUT = "guess";

    public string Layout => LAYOUT;

    public string? TextsSlot => null;

    public PollResults DefaultResults => PollResults.AfterClose;

    public IReadOnlyList<string> Texts(JsonElement slots) => [];

    public QuestionAsk Ask(JsonElement slots) => AskOf(slots);

    public string Shape(JsonElement slots)
    {
        var ask = AskOf(slots);
        return $"{LAYOUT}:{ask.Lowest}:{ask.Highest}";
    }

    public QuestionRoundSettings? Settings(string shape)
        => shape.Split(':') is [LAYOUT, var low, var high]
            && int.TryParse(low, out var lowest)
            && int.TryParse(high, out var highest)
                ? new QuestionRoundSettings.Guess(lowest, highest)
                : null;

    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
    {
        var range = (QuestionAsk.Guess)ask;
        if (values.Count != 1)
        {
            return "values: expected 1 numbers";
        }

        return values[0] < range.Lowest || values[0] > range.Highest ? $"values[0]: must be {range.Lowest} to {range.Highest}" : null;
    }

    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
    {
        var range = (QuestionAsk.Guess)ask;
        var guesses = answers.Select(answer => answer[0]).Order().ToList();
        return new QuestionResults.Guess(GuessBins.Of(range.Lowest, range.Highest, guesses), MiddleOf(guesses));
    }

    public bool HasRoom => false;

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results) => null;

    public IReadOnlyList<int>? Guesses(IReadOnlyList<IReadOnlyList<int>> answers)
        => answers.Select(answer => answer[0]).Order().ToList();

    // The median of the sorted guesses: for an even count the mean of the middle two, rounded half up.
    private static int? MiddleOf(IReadOnlyList<int> sorted)
        => sorted.Count == 0 ? null : (int)(((long)sorted[(sorted.Count - 1) / 2] + sorted[sorted.Count / 2] + 1) / 2);

    private static QuestionAsk.Guess AskOf(JsonElement slots)
        => new(QuestionSlots.Whole(slots, "lowest"), QuestionSlots.Whole(slots, "highest"));
}
