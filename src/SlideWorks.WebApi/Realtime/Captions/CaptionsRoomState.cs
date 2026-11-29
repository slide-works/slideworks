namespace SlideWorks.WebApi.Realtime.Captions;

// A deck's captions room (L9): in memory, per process. RunId changes when the room goes Live from Off. LastFinalSeq is the
// seq of the last final of the run, for dropping a late partial.
public sealed record CaptionsRoomState(
    CaptionsRunState State,
    CaptionsPausedBy? PausedBy,
    IReadOnlyList<string> Listening,
    bool KeepTranscript,
    Guid RunId,
    string? SpeakerConnectionId,
    Guid? SpeakerUserId,
    string? SpeakerName,
    long LastFinalSeq)
{
    public static readonly CaptionsRoomState Off = new(CaptionsRunState.Off, null, [], false, Guid.Empty, null, null, null, 0);
}
