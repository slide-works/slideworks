namespace SlideWorks.WebApi.Realtime.Captions;

// What SetCaptions asks of the room (L1). PausedBy is required with Paused and must be null otherwise.
public sealed record CaptionsUpdate(
    CaptionsRunState State,
    IReadOnlyList<string> Listening,
    bool KeepTranscript,
    CaptionsPausedBy? PausedBy = null);
