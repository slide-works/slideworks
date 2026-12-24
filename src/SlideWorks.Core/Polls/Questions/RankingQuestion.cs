using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// Ranking: a guest puts every item in order, and the room sees the order or the winner.
public sealed class RankingQuestion : IQuestionType
{
    public const string LAYOUT = "ranking";

    private const string TEXTS = "items";

    public string Layout => LAYOUT;

    public string? TextsSlot => TEXTS;

    public PollResults DefaultResults => PollResults.Live;

    public IReadOnlyList<string> Texts(JsonElement slots) => QuestionSlots.Texts(slots, TEXTS);

    public QuestionAsk Ask(JsonElement slots) => new QuestionAsk.Ranking(FindOf(slots));

    public string Shape(JsonElement slots)
        => $"{LAYOUT}:{Texts(slots).Count}:{(FindOf(slots) == RankingFind.Winner ? "winner" : "order")}";

    public QuestionRoundSettings? Settings(string shape) => shape.Split(':') switch
    {
        [LAYOUT, _, "order"] => new QuestionRoundSettings.Ranking(RankingFind.Order),
        [LAYOUT, _, "winner"] => new QuestionRoundSettings.Ranking(RankingFind.Winner),
        _ => null,
    };

    // An answer is the items' positions, first choice first.
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
    {
        var everyItemOnce = values.Count == textCount
            && values.Distinct().Count() == textCount
            && values.All(item => item >= 0 && item < textCount);
        return everyItemOnce ? null : "values: rank every item once";
    }

    // With no answers there is no order: null averages, an empty order and no run-off.
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
    {
        // Each item's places added up, 1 for a first choice. Everyone ranks every item, so the smaller sum is the better
        // average, with nothing lost to rounding.
        var placeSums = new long[textCount];
        foreach (var answer in answers)
        {
            for (var place = 0; place < answer.Count; place++)
            {
                placeSums[answer[place]] += place + 1;
            }
        }

        var rows = placeSums.Select(sum => new QuestionResults.RankingRow(QuestionResults.AverageOf(sum, answers.Count)))
            .ToList();
        if (answers.Count == 0)
        {
            return new QuestionResults.Ranking(rows, [], null);
        }

        if (((QuestionAsk.Ranking)ask).Find == RankingFind.Winner)
        {
            var (runoff, runoffOrder) = RunoffCount.Count(answers, placeSums);
            return new QuestionResults.Ranking(rows, runoffOrder, runoff);
        }

        // Stable, so a tie goes to the item written first.
        var order = Enumerable.Range(0, textCount).OrderBy(item => placeSums[item]).ToList();
        return new QuestionResults.Ranking(rows, order, null);
    }

    // Each item's place in the order, 1 for the best; null while there is no order.
    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results)
    {
        var ranking = (QuestionResults.Ranking)results;
        var places = new decimal?[ranking.Rows.Count];
        for (var place = 0; place < ranking.Order.Count; place++)
        {
            places[ranking.Order[place]] = place + 1;
        }

        return places;
    }

    private static RankingFind FindOf(JsonElement slots)
        => QuestionSlots.Text(slots, "find") == "winner" ? RankingFind.Winner : RankingFind.Order;
}
