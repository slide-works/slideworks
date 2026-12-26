namespace SlideWorks.LoadTest;

// What became of one answer in a run against a round with a time limit (--last).
public enum AnswerVerdict
{
    Accepted,
    RefusedLate,
    RefusedInTime,
    Failed,
}
