namespace SlideWorks.LoadTest;

// The answers of a run against a round with a time limit (--last). Failed is every answer refused or lost for a reason
// other than the time, and NoRound the voters who joined but had no open round to answer. LateSentEarly is how many of the
// late answers were sent longer before the end than a write may take, so they waited for the app to get to them.
// EarliestLateMsBeforeEnd is that lead, by RoundEnd.Left, for the earliest of the late ones.
public sealed record TimeLimitResult(
    int Accepted, int RefusedLate, int RefusedInTime, int Failed, int NoRound, int LateSentEarly, double? EarliestLateMsBeforeEnd);
