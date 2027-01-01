using SlideWorks.Core.Polls;

namespace SlideWorks.WebApi.Realtime.Presenting;

// A spin that still has time to run (SW-623 C3). Id is the server's time in milliseconds when it was made, and is how
// clients tell spins apart.
public sealed record WheelSpin(long Id, RoundClock Clock, double Land);
