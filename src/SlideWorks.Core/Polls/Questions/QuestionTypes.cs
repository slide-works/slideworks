namespace SlideWorks.Core.Polls.Questions;

// The registry of question types, by layout.
public static class QuestionTypes
{
    private const string POLL_LAYOUT = "poll";

    private static readonly IReadOnlyDictionary<string, IQuestionType> ByLayout =
        new IQuestionType[] { new ScalesQuestion(), new RankingQuestion(), new PointsQuestion(), new GridQuestion(), new GuessQuestion(), new PinQuestion() }
            .ToDictionary(type => type.Layout, StringComparer.Ordinal);

    // The layout's question type, or null when the layout is not a question (a poll is not).
    public static IQuestionType? Find(string layout) => ByLayout.GetValueOrDefault(layout);

    // Whether the layout runs on a poll's rounds: a poll and every question. Q&A, word cloud and open text keep their own.
    public static bool RunsRounds(string layout) => layout == POLL_LAYOUT || ByLayout.ContainsKey(layout);
}
