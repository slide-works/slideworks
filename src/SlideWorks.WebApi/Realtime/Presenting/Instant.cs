namespace SlideWorks.WebApi.Realtime.Presenting;

// Both clocks read together, once per registry call: the wall clock as Unix ms and the monotonic timestamp.
internal readonly record struct Instant(long UtcMs, long Timestamp);
