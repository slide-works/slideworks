using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// What one round of a poll or a question said, as the results show it (K2). The numbers and what the round ran with are
// the round's own. A grid's axis labels and a pin's alt aren't kept: they are the slide's now, and "" when the slide is no
// longer that type (K3).
public static class PollRoundAnswers
{
    // slide is the round's own, or null for a quick poll's, which is never a grid or a pin. real is the number the room
    // was shown on a guess, when one was kept.
    public static RoundAnswers Of(PollResultsRound round, ResultSlide? slide, int? real)
        => (round.Results, round.Settings) switch
        {
            (null, _) => new RoundAnswers.Choices([.. round.Options.Zip(round.Counts, (text, count) => new RoundAnswers.Option(text, count))]),
            (QuestionResults.Scales results, QuestionRoundSettings.Scales settings) => new RoundAnswers.Scales(
                settings.Min,
                settings.Max,
                [.. round.Options.Zip(results.Rows, (text, row) => new RoundAnswers.ScaleRow(text, row.Average))]),
            (QuestionResults.Ranking results, QuestionRoundSettings.Ranking settings) => new RoundAnswers.Ranking(
                settings.Find == RankingFind.Winner ? RoundAnswers.RankingBy.Winner : RoundAnswers.RankingBy.Average,
                [.. InOrder(results.Order, results.Rows.Count).Select(i => new RoundAnswers.RankedRow(round.Options[i], results.Rows[i].Average))]),
            (QuestionResults.Points results, QuestionRoundSettings.Points settings) => new RoundAnswers.Points(
                settings.Voting,
                [.. InOrder(results.Order, results.Rows.Count).Select(i => new RoundAnswers.PointsRow(round.Options[i], results.Rows[i].Average, results.Rows[i].Total))]),
            (QuestionResults.Guess results, QuestionRoundSettings.Guess settings) => new RoundAnswers.Guess(
                settings.Lowest,
                settings.Highest,
                results.Bins,
                results.Middle,
                real),
            (QuestionResults.Grid results, QuestionRoundSettings.Grid) => GridOf(round.Options, results, AskOf(slide, GridQuestion.LAYOUT) as QuestionAsk.Grid),
            (QuestionResults.Pin results, QuestionRoundSettings.Pin settings) => new RoundAnswers.Pin(
                settings.Image,
                (AskOf(slide, PinQuestion.LAYOUT) as QuestionAsk.Pin)?.Image.Alt ?? "",
                results.Dots,
                results.Busiest),
            _ => throw new InvalidOperationException($"A {round.Type} round has results and settings that don't go together."),
        };

    // The stored order is empty when nobody answered: the rows then stay as written.
    private static IEnumerable<int> InOrder(IReadOnlyList<int> order, int rows) => order.Count == 0 ? Enumerable.Range(0, rows) : order;

    private static QuestionAsk? AskOf(ResultSlide? slide, string type)
        => slide?.Layout == type ? PollReader.AskOf(slide.Layout, slide.SlotsJson) : null;

    private static RoundAnswers.Grid GridOf(IReadOnlyList<string> items, QuestionResults.Grid results, QuestionAsk.Grid? ask)
        => new(
            ask?.X ?? ["", ""],
            ask?.Y ?? ["", ""],
            [.. items.Zip(results.Rows, (text, row) => new RoundAnswers.GridItem(text, row?.X, row?.Y))]);
}
