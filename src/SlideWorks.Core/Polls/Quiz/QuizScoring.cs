namespace SlideWorks.Core.Polls.Quiz;

// The points of one answer (SW-11 C9). Points are never stored: they are worked out from the rounds each time.
public static class QuizScoring
{
    public const int FULL_POINTS = 1000;

    // share is 1 for right and 0 for wrong or none. Speed loses points evenly from the full number at 0 ms to none at the
    // limit, which includes any added time. Halves go away from zero.
    public static int Points(QuizScoringMode scoring, decimal share, int elapsedMs, int limitMs)
    {
        var points = scoring == QuizScoringMode.Accuracy
            ? FULL_POINTS * share
            : FULL_POINTS * share * Math.Max(0, limitMs - elapsedMs) / limitMs;
        return (int)Math.Round(points, MidpointRounding.AwayFromZero);
    }
}
