using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// Ranking: a guest puts every item in order, and the room sees the order or the winner.
public sealed class RankingQuestion : IQuestionType
{
    public const string LAYOUT = "ranking";

    public string Layout => LAYOUT;

    public PollResults DefaultResults => PollResults.Live;

    public IReadOnlyList<string> Texts(JsonElement slots) => QuestionSlots.Texts(slots, "items");

    public QuestionAsk Ask(JsonElement slots) => new QuestionAsk.Ranking(FindOf(slots));

    public string Shape(JsonElement slots)
        => $"{LAYOUT}:{Texts(slots).Count}:{(FindOf(slots) == RankingFind.Winner ? "winner" : "order")}";

    // TODO: replaced by the ranking's answer rule (C2).
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
        => throw new NotSupportedException("Ranking answers aren't checked yet.");

    // TODO: replaced by the average place and the run-off (C3).
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
        => throw new NotSupportedException("Rankings aren't counted yet.");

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
