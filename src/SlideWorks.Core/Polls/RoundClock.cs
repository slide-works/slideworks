namespace SlideWorks.Core.Polls;

// The clock of an open round with a time limit, as it goes on the wire. ClosesAt and Now are Unix milliseconds by the
// server's clock; Now is the moment of sending, so a receiver needs no clock of its own that agrees with the server's.
// LimitMs is the round's full time, any added time included.
public sealed record RoundClock(long ClosesAt, int LimitMs, long Now);
