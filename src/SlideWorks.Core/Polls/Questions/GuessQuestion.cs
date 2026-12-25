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

    // TODO: the rule for a guess replaces this.
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
        => throw new NotImplementedException("A guess is not checked yet.");

    // TODO: the bins and the middle guess replace this.
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
        => throw new NotImplementedException("Guesses are not counted yet.");

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results) => null;

    public IReadOnlyList<int>? Guesses(IReadOnlyList<IReadOnlyList<int>> answers)
        => answers.Select(answer => answer[0]).Order().ToList();

    private static QuestionAsk.Guess AskOf(JsonElement slots)
        => new(QuestionSlots.Whole(slots, "lowest"), QuestionSlots.Whole(slots, "highest"));
}
