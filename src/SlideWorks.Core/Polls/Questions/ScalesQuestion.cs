using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// Scales: each statement is scored from min to max, and the room sees each statement's average and spread.
public sealed class ScalesQuestion : IQuestionType
{
    public const string LAYOUT = "scales";

    private const string TEXTS = "statements";

    private const int DEFAULT_MIN = 1;
    private const int DEFAULT_MAX = 5;

    public string Layout => LAYOUT;

    public string? TextsSlot => TEXTS;

    public PollResults DefaultResults => PollResults.Live;

    public IReadOnlyList<string> Texts(JsonElement slots) => QuestionSlots.Texts(slots, TEXTS);

    public QuestionAsk Ask(JsonElement slots) => AskOf(slots);

    public string Shape(JsonElement slots)
    {
        var ask = AskOf(slots);
        return $"{LAYOUT}:{Texts(slots).Count}:{ask.Min}:{ask.Max}";
    }

    public QuestionRoundSettings? Settings(string shape)
        => shape.Split(':') is [LAYOUT, _, var min, var max]
            && int.TryParse(min, out var lowest)
            && int.TryParse(max, out var highest)
                ? new QuestionRoundSettings.Scales(lowest, highest)
                : null;

    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
    {
        var scale = (QuestionAsk.Scales)ask;
        if (values.Count != textCount)
        {
            return $"values: expected {textCount} numbers";
        }

        for (var i = 0; i < values.Count; i++)
        {
            if (values[i] < scale.Min || values[i] > scale.Max)
            {
                return $"values[{i}]: must be {scale.Min} to {scale.Max}";
            }
        }

        return null;
    }

    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
    {
        var scale = (QuestionAsk.Scales)ask;
        var rows = Enumerable.Range(0, textCount).Select(statement =>
        {
            var counts = new int[scale.Max - scale.Min + 1];
            long sum = 0;
            foreach (var answer in answers)
            {
                counts[answer[statement] - scale.Min]++;
                sum += answer[statement];
            }

            return new QuestionResults.ScalesRow(QuestionResults.AverageOf(sum, answers.Count), counts);
        });
        return new QuestionResults.Scales(rows.ToList());
    }

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results)
        => ((QuestionResults.Scales)results).Rows.Select(row => row.Average).ToList();

    private static QuestionAsk.Scales AskOf(JsonElement slots) => new(
        QuestionSlots.Whole(slots, "min", DEFAULT_MIN),
        QuestionSlots.Whole(slots, "max", DEFAULT_MAX),
        QuestionSlots.Text(slots, "minLabel"),
        QuestionSlots.Text(slots, "maxLabel"));
}
