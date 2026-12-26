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

    // An answer is x and y for each idea, in written order: x from the left, y from the bottom.
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values) => PlaceDots.Check(values, textCount * 2);

    // With no answers there are no averages and no dots. The dots are ordered by idea first.
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
    {
        var rows = new List<QuestionResults.GridRow?>(textCount);
        var dots = new List<IReadOnlyList<int>>();
        for (var item = 0; item < textCount; item++)
        {
            var places = answers.Select(answer => (X: answer[2 * item], Y: answer[(2 * item) + 1])).ToList();
            rows.Add(places.Count == 0
                ? null
                : new QuestionResults.GridRow(AverageOf(places.Sum(place => place.X), places.Count), AverageOf(places.Sum(place => place.Y), places.Count)));
            dots.AddRange(PlaceDots.Of(places).Select(dot => new[] { item, dot.X, dot.Y, dot.Count }));
        }

        return new QuestionResults.Grid(rows, dots);
    }

    public bool HasRoom => false;

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results) => null;

    // A grid's average is a whole number (C3), half away from zero.
    private static int AverageOf(long sum, int count) => (int)Math.Round((decimal)sum / count, MidpointRounding.AwayFromZero);
}
