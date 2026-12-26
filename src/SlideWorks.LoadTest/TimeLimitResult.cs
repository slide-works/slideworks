namespace SlideWorks.LoadTest;

// The answers of a run against a round with a time limit (--last). Failed is every answer refused or lost for a reason
// other than the time. EarliestLateMsBeforeEnd is how long before the end, by RoundEnd.Left, the earliest answer refused
// as late was sent: large when the server is slow to get to a request.
public sealed record TimeLimitResult(int Accepted, int RefusedLate, int RefusedInTime, int Failed, double? EarliestLateMsBeforeEnd);
