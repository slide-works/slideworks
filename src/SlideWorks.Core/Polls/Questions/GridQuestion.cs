using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// 2x2 grid: a guest places each idea on two axes, and the room sees where each one landed.
public sealed class GridQuestion : IQuestionType
{
    public const string LAYOUT = "grid";

    private const string TEXTS = "items";

    public string Layout => LAYOUT;

    public string? TextsSlot => TEXTS;

    public PollResults DefaultResults => PollResults.AfterClose;

    public IReadOnlyList<string> Texts(JsonElement slots) => QuestionSlots.Texts(slots, TEXTS);

    public QuestionAsk Ask(JsonElement slots) => new QuestionAsk.Grid(QuestionSlots.Texts(slots, "x"), QuestionSlots.Texts(slots, "y"));

    public string Shape(JsonElement slots) => $"{LAYOUT}:{Texts(slots).Count}";

    public QuestionRoundSettings? Settings(string shape)
        => shape.Split(':') is [LAYOUT, var items] && int.TryParse(items, out var count)
            ? new QuestionRoundSettings.Grid(count)
            : null;

    // TODO: the rule for a grid's values replaces this.
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
        => throw new NotImplementedException("A grid's answers are not checked yet.");

    // TODO: the averages and the dots replace this.
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
        => throw new NotImplementedException("A grid's answers are not counted yet.");

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results) => null;
}
