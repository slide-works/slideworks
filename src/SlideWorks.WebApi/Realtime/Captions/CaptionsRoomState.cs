using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.Captions;

// A deck's captions room (L9): in ILiveStore, so every pod sees it. RunId changes when the room goes Live from Off.
// LastFinalSeq is the seq of the last final of the run, for dropping a late partial. SpeakerPodId is the pod the speaker's
// connection is on (ICaptionsRoom stamps it when a speaker is set without one), and ReconnectDeadlineMs the wall-clock Unix ms
// at which a Reconnecting room goes Off (null in any other state).
public sealed record CaptionsRoomState(
    CaptionsRunState State,
    CaptionsPausedBy? PausedBy,
    IReadOnlyList<string> Listening,
    bool KeepTranscript,
    Guid RunId,
    string? SpeakerConnectionId,
    Guid? SpeakerUserId,
    string? SpeakerName,
    long LastFinalSeq,
    string? SpeakerPodId = null,
    long? ReconnectDeadlineMs = null)
{
    // The version this state was read at (0: the room is Off and has no entry). A state carrying one is written back only if the
    // stored version is still it, so a holder whose lock lease lapsed cannot overwrite another pod's change. A state with none
    // (built from scratch, as a test does) is written as it is. Never stored.
    [JsonIgnore]
    public long? Version { get; init; }

    // The captionsState event for this room.
    public CaptionsState ToEvent(string deckId) => new(deckId, State, PausedBy, Listening, SpeakerName);

    public static readonly CaptionsRoomState Off = new(CaptionsRunState.Off, null, [], false, Guid.Empty, null, null, null, 0);
}
