namespace SlideWorks.WebApi.Features.Qa;

// The pod signal (D16) that a session's reaction taps were written to the database: sent after each flush that wrote
// something, on every pod's IPodSignals. Pod-local timers and caches of the session's totals can drop on it.
public sealed record ReactionsFlushed(Guid SessionId);
