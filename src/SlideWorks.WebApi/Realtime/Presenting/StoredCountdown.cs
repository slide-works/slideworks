namespace SlideWorks.WebApi.Realtime.Presenting;

// The one countdown of a presentation as StoredPresentation keeps it (SW-614 C4). LeftMs is the time left at Since, which
// a running countdown measures from (see Mark).
internal sealed record StoredCountdown(
    Guid SlideId,
    CountdownState State,
    long LeftMs,
    Mark Since,
    long LimitMs,
    long SetMs,
    long WarnMs,
    string? Label,
    bool Chime);
